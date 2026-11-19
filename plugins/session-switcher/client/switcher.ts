import type { AgentFeed, AgentInfo } from "./hosts";
import type { TextKey } from "./i18n";
import {
  CLOSED,
  compactAgo,
  listSessions,
  sameSession,
  selectIndex,
  selectedSession,
  sessionKey,
  stepSwitcher,
  type OpenableSession,
  type SessionRef,
  type SwitcherState,
} from "./model";
import { createOverlay, type Row } from "./overlay";
import { createPage } from "./page";
import { createPrefs, defaultPrefs, type PrefsStore } from "./prefs";
import { createRecentSessions } from "./recent";

/** A quick press and release switches without the list ever showing, as with Cmd+Tab. */
const SHOW_DELAY_MS = 150;
/** How often the session on screen is read. */
const TRACK_MS = 300;
/** Bumped when the shared switcher's shape changes, so a reloaded plugin replaces an old one. */
const VERSION = 1;
const GLOBAL_KEY = "__paseoSessionSwitcher";

export type Text = (key: TextKey) => string;

interface HostEntry {
  feed: AgentFeed;
  text: Text;
  /** The host's server ID, learned from the page: plugin code is not told which host it runs for. */
  serverId: string | null;
}

export interface Switcher {
  readonly prefs: PrefsStore;
  readonly platform: { mac: boolean; desktop: boolean };
  /** Opens the switcher from a menu: it stays open until a choice or Escape. */
  openSticky(): void;
  /** Adds a host's agents; returns its removal. */
  addHost(feed: AgentFeed, text: Text): () => void;
}

interface Shared extends Switcher {
  version: number;
  hosts: Set<HostEntry>;
  dispose(): void;
}

/**
 * Paseo runs a plugin's client once per connected host, but the page has one keyboard and one
 * switcher, so every run shares one switcher kept on the window. The last run to stop removes it.
 */
export function joinSwitcher(win: Window & typeof globalThis, feed: AgentFeed, text: Text): {
  switcher: Switcher;
  release: () => void;
} {
  const store = win as unknown as Record<string, Shared | undefined>;
  let shared = store[GLOBAL_KEY];
  if (shared && shared.version !== VERSION) {
    // An older copy of the plugin made it; move its hosts over to this one.
    const hosts = shared.hosts;
    shared.dispose();
    shared = createSwitcher(win);
    for (const host of hosts) shared.hosts.add(host);
  }
  shared ??= createSwitcher(win);
  store[GLOBAL_KEY] = shared;
  const owner = shared;
  const remove = owner.addHost(feed, text);
  return {
    switcher: owner,
    release() {
      remove();
      if (owner.hosts.size === 0 && store[GLOBAL_KEY] === owner) {
        owner.dispose();
        delete store[GLOBAL_KEY];
      }
    },
  };
}

function detectPlatform(win: Window & typeof globalThis) {
  const nav = win.navigator;
  const mac = /Mac|iPhone|iPad/.test(nav.platform || nav.userAgent);
  const desktop = Boolean((win as unknown as { paseoDesktop?: unknown }).paseoDesktop) || /Electron/.test(nav.userAgent);
  return { mac, desktop };
}

function storageOf(win: Window & typeof globalThis): Storage | null {
  try {
    return win.localStorage;
  } catch {
    return null;
  }
}

function basename(path: string): string {
  return path.replace(/\/+$/, "").split("/").pop() || path;
}

export function createSwitcher(win: Window & typeof globalThis): Shared {
  const platform = detectPlatform(win);
  const storage = storageOf(win);
  const prefs = createPrefs(storage, defaultPrefs(platform));
  const recent = createRecentSessions(storage);
  const page = createPage(win);
  const hosts = new Set<HostEntry>();
  let state: SwitcherState = CLOSED;
  let mode: "hold" | "sticky" = "hold";
  let showTimer: ReturnType<typeof setTimeout> | null = null;
  let onScreen: SessionRef | null = null;

  const overlay = createOverlay(win, {
    choose(index) {
      setState(selectIndex(state, index));
      commit();
    },
    highlight(index) {
      setState(selectIndex(state, index));
    },
    step(delta) {
      step(delta);
    },
    cancel,
  });

  function text(key: TextKey): string {
    for (const host of hosts) return host.text(key);
    return key;
  }

  // ---- hosts and agents -----------------------------------------------------------------------

  function serverOf(host: HostEntry): string | null {
    if (host.serverId) return host.serverId;
    for (const agent of host.feed.get().values()) {
      const serverId = agent.workspaceId ? page.serverOfWorkspace(agent.workspaceId) : null;
      if (serverId) return (host.serverId = serverId);
    }
    if (hosts.size === 1) host.serverId = page.onlyHost();
    return host.serverId;
  }

  function agents(): Map<string, { serverId: string; info: AgentInfo }> {
    const all = new Map<string, { serverId: string; info: AgentInfo }>();
    for (const host of hosts) {
      const serverId = serverOf(host);
      if (!serverId) continue;
      for (const info of host.feed.get().values()) {
        all.set(sessionKey({ serverId, agentId: info.agentId }), { serverId, info });
      }
    }
    return all;
  }

  // ---- what is on screen ----------------------------------------------------------------------

  function track() {
    const session = page.currentSession();
    if (session) {
      // The agent on screen tells its host's server ID.
      for (const host of hosts) {
        if (!host.serverId && host.feed.get().has(session.agentId)) host.serverId = session.serverId;
      }
    }
    if (session === onScreen || (session && onScreen && sameSession(session, onScreen))) return;
    const now = Date.now();
    if (onScreen) recent.markSeen(onScreen, now);
    if (session) recent.remember(session, now);
    onScreen = session;
  }

  // ---- opening and moving ---------------------------------------------------------------------

  function setState(next: SwitcherState) {
    state = next;
    if (state.status === "open" && overlay.isShown()) overlay.select(state.index);
  }

  function rows(sessions: readonly { serverId: string; agentId: string; at: number | null }[]): Row[] {
    const known = agents();
    const now = Date.now();
    return sessions.map((entry) => {
      const found = known.get(sessionKey(entry))?.info;
      const project = found?.projectName || (found ? basename(found.cwd) : "");
      return {
        key: sessionKey(entry),
        title: found?.title || text("newAgent"),
        subtitle: found ? found.workspaceName || found.projectName || basename(found.cwd) : "",
        status: found?.status ?? null,
        statusLabel: found ? text(`status.${found.status}` as TextKey) : null,
        ago: entry.at === null ? null : compactAgo(entry.at, now),
        icon: found ? page.projectIcon(entry.serverId, found.cwd) : null,
        letter: project.charAt(0).toUpperCase(),
      };
    });
  }

  function show() {
    showTimer = null;
    if (state.status !== "open") return;
    overlay.show(rows(state.sessions), state.index, prefs.get().style, page.theme());
  }

  function step(delta: 1 | -1, openMode: "hold" | "sticky" = "hold") {
    if (state.status === "open") {
      setState(stepSwitcher(state, { delta, sessions: [], current: null }));
      return;
    }
    track();
    const { order, maxSessions } = prefs.get();
    const openable: OpenableSession[] = [];
    for (const { serverId, info } of agents().values()) {
      openable.push({ serverId, agentId: info.agentId, lastActivityAt: info.lastActivityAt });
    }
    const current = page.currentSession();
    const next = stepSwitcher(state, {
      delta,
      sessions: listSessions({
        order,
        recentlyViewed: recent.get(),
        sessions: openable,
        current,
        now: Date.now(),
        limit: maxSessions,
      }),
      current,
    });
    if (next.status !== "open") return;
    state = next;
    mode = openMode;
    if (openMode === "sticky") show();
    else showTimer = setTimeout(show, SHOW_DELAY_MS);
  }

  function close() {
    if (showTimer) clearTimeout(showTimer);
    showTimer = null;
    state = CLOSED;
    overlay.hide();
  }

  function commit() {
    const selected = selectedSession(state);
    close();
    if (selected) page.open(selected);
  }

  function cancel() {
    close();
  }

  // ---- input ----------------------------------------------------------------------------------

  function holdsModifier(event: KeyboardEvent): boolean {
    return prefs.get().shortcut === "ctrl" ? event.ctrlKey : event.altKey;
  }

  function isShortcut(event: KeyboardEvent): boolean {
    if (event.key !== "Tab" && event.code !== "Tab") return false;
    const ctrl = prefs.get().shortcut === "ctrl";
    return ctrl
      ? event.ctrlKey && !event.altKey && !event.metaKey
      : event.altKey && !event.ctrlKey && !event.metaKey;
  }

  function stop(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (isShortcut(event)) {
      stop(event);
      step(event.shiftKey ? -1 : 1);
      return;
    }
    if (state.status !== "open") return;
    const key = event.key;
    if (key === "Escape") {
      stop(event);
      cancel();
    } else if (key === "Enter") {
      stop(event);
      commit();
    } else if (key === "ArrowDown" || key === "ArrowRight" || (key === "Tab" && !event.shiftKey)) {
      stop(event);
      step(1);
    } else if (key === "ArrowUp" || key === "ArrowLeft" || key === "Tab") {
      stop(event);
      step(-1);
    } else if (!["Alt", "Control", "Meta", "Shift"].includes(key)) {
      // The open switcher has the keyboard: nothing typed reaches the composer behind it.
      stop(event);
    }
  }

  function onKeyUp(event: KeyboardEvent) {
    // Like Cmd+Tab, the choice lands when the modifier is let go.
    if (state.status === "open" && mode === "hold" && !holdsModifier(event)) {
      stop(event);
      commit();
    }
  }

  function onPointer(event: Event) {
    page.notePane(event.target);
  }

  function onBlur() {
    if (state.status === "open" && mode === "hold") cancel();
  }

  win.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("keyup", onKeyUp, true);
  win.addEventListener("blur", onBlur);
  win.document.addEventListener("pointerdown", onPointer, true);
  win.document.addEventListener("focusin", onPointer, true);
  const timer = setInterval(track, TRACK_MS);
  track();

  return {
    version: VERSION,
    hosts,
    prefs,
    platform,
    openSticky() {
      if (state.status === "open") return;
      step(1, "sticky");
    },
    addHost(feed, hostText) {
      const host: HostEntry = { feed, text: hostText, serverId: null };
      hosts.add(host);
      return () => {
        hosts.delete(host);
      };
    },
    dispose() {
      close();
      clearInterval(timer);
      win.removeEventListener("keydown", onKeyDown, true);
      win.removeEventListener("keyup", onKeyUp, true);
      win.removeEventListener("blur", onBlur);
      win.document.removeEventListener("pointerdown", onPointer, true);
      win.document.removeEventListener("focusin", onPointer, true);
    },
  };
}
