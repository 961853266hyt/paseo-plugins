import type { SessionRef } from "./model";

/*
 * Paseo's web DOM, read and driven here and nowhere else. The host DOM is not a public plugin API,
 * so every selector and route this plugin depends on (verified on Paseo 0.15) lives in this file:
 * - route:   /h/<serverId>/workspace/<workspaceId>
 * - deck:    workspace-deck-entry-<serverId>:<workspaceId>, the workspace on screen
 * - pane:    workspace-pane-<paneId>, each split of the deck
 * - tab:     workspace-tab-agent_<agentId>, aria-selected on the pane's open tab
 * - opening: /h/<serverId>/agent/<agentId> finds the agent's workspace and selects its tab
 * - sidebar: sidebar-workspace-row-<serverId>:<workspaceId>,
 *            sidebar-project-row-host:<serverId>:<project path> holding project-icon-only
 * - hosts:   localStorage "@paseo:daemon-registry"
 */

const ROUTE = /^\/h\/([^/]+)\/workspace\/([^/?#]+)/;
const AGENT_TAB = "workspace-tab-agent_";
const PANE = '[data-testid^="workspace-pane-"]';
const WORKSPACE_ROW = "sidebar-workspace-row-";
const PROJECT_ROW = "sidebar-project-row-host:";
const HOSTS_KEY = "@paseo:daemon-registry";

function decode(segment: string | undefined): string | null {
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export interface ProjectIcon {
  /** An image the project has, else a lettered square in the sidebar's colors. */
  src: string | null;
  letter: string;
  background: string | null;
  color: string | null;
}

export interface Theme {
  surface: string;
  foreground: string;
  dark: boolean;
  font: string;
}

export function createPage(win: Window & typeof globalThis) {
  const doc = win.document;
  /** The pane the user last clicked or focused, per workspace. */
  const focusedPane = new Map<string, string>();
  const icons = new Map<string, ProjectIcon>();

  function byTestId(id: string, root: ParentNode = doc): HTMLElement | null {
    return root.querySelector(`[data-testid="${win.CSS.escape(id)}"]`);
  }

  function route(): { serverId: string; workspaceId: string } | null {
    const match = ROUTE.exec(win.location.pathname);
    const serverId = decode(match?.[1]);
    const workspaceId = decode(match?.[2]);
    return serverId && workspaceId ? { serverId, workspaceId } : null;
  }

  function deck(): HTMLElement | null {
    const here = route();
    return here ? byTestId(`workspace-deck-entry-${here.serverId}:${here.workspaceId}`) : null;
  }

  function selectedAgent(scope: ParentNode): string | null {
    const tab = scope.querySelector<HTMLElement>(`[data-testid^="${AGENT_TAB}"][aria-selected="true"]`);
    return tab?.dataset.testid?.slice(AGENT_TAB.length) || null;
  }

  /** Remembers the pane an event landed in, so split views know which agent is in front. */
  function notePane(target: EventTarget | null) {
    const here = route();
    const pane = (target as Element | null)?.closest?.(PANE) as HTMLElement | null;
    if (here && pane?.dataset.testid && deck()?.contains(pane)) {
      focusedPane.set(`${here.serverId}:${here.workspaceId}`, pane.dataset.testid);
    }
  }

  /** The agent on screen: the open agent tab of the focused pane of the workspace on screen. */
  function currentSession(): SessionRef | null {
    const here = route();
    const scope = deck();
    if (!here || !scope) return null;
    const panes = Array.from(scope.querySelectorAll<HTMLElement>(PANE));
    const active = doc.activeElement?.closest?.(PANE) as HTMLElement | null;
    const remembered = focusedPane.get(`${here.serverId}:${here.workspaceId}`);
    const pane =
      (active && scope.contains(active) ? active : null) ??
      panes.find((candidate) => candidate.dataset.testid === remembered) ??
      panes[0] ??
      null;
    const agentId = pane ? selectedAgent(pane) : panes.length === 0 ? selectedAgent(scope) : null;
    return agentId ? { serverId: here.serverId, agentId } : null;
  }

  /** Opens a session: its tab when it is in the workspace on screen, else its deep link. */
  function open({ serverId, agentId }: SessionRef) {
    const here = route();
    const tab = here?.serverId === serverId ? deck()?.querySelector<HTMLElement>(
      `[data-testid="${win.CSS.escape(AGENT_TAB + agentId)}"]`,
    ) : null;
    if (tab) {
      tab.click();
      return;
    }
    const path = `/h/${encodeURIComponent(serverId)}/agent/${encodeURIComponent(agentId)}`;
    win.history.pushState(win.history.state, "", path);
    win.dispatchEvent(new win.PopStateEvent("popstate", { state: win.history.state }));
  }

  /** The host a workspace belongs to, from its sidebar row or the route showing it. */
  function serverOfWorkspace(workspaceId: string): string | null {
    const here = route();
    if (here?.workspaceId === workspaceId) return here.serverId;
    const row = doc.querySelector<HTMLElement>(
      `[data-testid^="${WORKSPACE_ROW}"][data-testid$=":${win.CSS.escape(workspaceId)}"]`,
    );
    const key = row?.dataset.testid?.slice(WORKSPACE_ROW.length);
    return key ? key.slice(0, key.length - workspaceId.length - 1) : null;
  }

  /** The app's only saved host, when it has exactly one. */
  function onlyHost(): string | null {
    try {
      const saved: unknown = JSON.parse(win.localStorage.getItem(HOSTS_KEY) ?? "null");
      const hosts = Array.isArray(saved) ? saved : (saved as { hosts?: unknown } | null)?.hosts;
      const serverId = Array.isArray(hosts) && hosts.length === 1 ? hosts[0]?.serverId : null;
      return typeof serverId === "string" ? serverId : null;
    } catch {
      return null;
    }
  }

  /**
   * The icon the sidebar shows a folder's project with: the project row whose path holds `cwd`
   * most closely. Remembered once seen, since a hidden or collapsed sidebar has no rows.
   */
  function projectIcon(serverId: string, cwd: string): ProjectIcon | null {
    const prefix = `${PROJECT_ROW}${serverId}:`;
    let best: { path: string; row: HTMLElement } | null = null;
    for (const row of doc.querySelectorAll<HTMLElement>(`[data-testid^="${win.CSS.escape(prefix)}"]`)) {
      const path = row.dataset.testid!.slice(prefix.length);
      const holds = cwd === path || cwd.startsWith(path.endsWith("/") ? path : `${path}/`);
      if (holds && (!best || path.length > best.path.length)) best = { path, row };
    }
    const cacheKey = `${serverId}:${best?.path ?? cwd}`;
    const icon = best && readIcon(best.row);
    if (icon) icons.set(cacheKey, icon);
    if (icon) return icon;
    for (const [key, cached] of icons) {
      const path = key.slice(serverId.length + 1);
      if (key.startsWith(`${serverId}:`) && (cwd === path || cwd.startsWith(`${path}/`))) return cached;
    }
    return null;
  }

  function readIcon(row: HTMLElement): ProjectIcon | null {
    const icon = byTestId("project-icon-only", row);
    if (!icon) return null;
    const img = icon.querySelector("img");
    const text = icon.querySelector<HTMLElement>('[dir="auto"]');
    let square: Element | null = text?.parentElement ?? null;
    let background: string | null = null;
    while (square && square !== icon.parentElement) {
      const color = win.getComputedStyle(square).backgroundColor;
      if (color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
        background = color;
        break;
      }
      square = square.parentElement;
    }
    return {
      src: img?.getAttribute("src") ?? null,
      letter: text?.textContent?.trim().charAt(0).toUpperCase() ?? "",
      background,
      color: text ? win.getComputedStyle(text).color : null,
    };
  }

  /** The app's colors, sampled from the screen: the main surface and its text. */
  function theme(): Theme {
    let surface = "rgb(255, 255, 255)";
    let element: Element | null =
      deck() ?? doc.querySelector('[data-testid="wide-shell"]') ?? doc.querySelector(`[data-testid^="${WORKSPACE_ROW}"]`);
    while (element) {
      const color = win.getComputedStyle(element).backgroundColor;
      if (color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
        surface = color;
        break;
      }
      element = element.parentElement;
    }
    const label =
      doc.querySelector(`[data-testid^="${WORKSPACE_ROW}"] [dir="auto"]`) ??
      doc.querySelector(`[data-testid^="workspace-tab-"] [dir="auto"]`);
    const dark = luminance(surface) < 0.5;
    const foreground = label ? win.getComputedStyle(label).color : dark ? "rgb(250, 250, 250)" : "rgb(24, 24, 27)";
    const font =
      win.getComputedStyle(doc.documentElement).getPropertyValue("--paseo-ui-font").trim() ||
      "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    return { surface, foreground, dark, font };
  }

  return { route, currentSession, notePane, open, serverOfWorkspace, onlyHost, projectIcon, theme };
}

export type Page = ReturnType<typeof createPage>;

/** Relative luminance of an `rgb()` color, 0 to 1. */
export function luminance(color: string): number {
  const match = /(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/.exec(color);
  if (!match) return 1;
  const [r, g, b] = match.slice(1, 4).map(Number) as [number, number, number];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
