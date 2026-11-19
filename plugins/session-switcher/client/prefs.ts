import {
  MAX_SESSIONS,
  MIN_SESSIONS,
  ORDERS,
  STYLES,
  type SwitcherOrder,
  type SwitcherStyle,
} from "./model";
import type { KeyValueStorage } from "./recent";

/** Which modifier opens the switcher with Tab. */
export type SwitcherShortcut = "alt" | "ctrl";
export const SHORTCUTS: readonly SwitcherShortcut[] = ["alt", "ctrl"];

export interface Prefs {
  order: SwitcherOrder;
  maxSessions: number;
  style: SwitcherStyle;
  shortcut: SwitcherShortcut;
}

export const PREFS_KEY = "session-switcher:prefs";

/**
 * Cmd+Tab belongs to macOS, so the Mac uses Option+Tab. Elsewhere Alt+Tab switches windows, so
 * the desktop app takes Ctrl+Tab, which browsers keep for their own tabs.
 */
export function defaultShortcut(platform: { mac: boolean; desktop: boolean }): SwitcherShortcut {
  return !platform.mac && platform.desktop ? "ctrl" : "alt";
}

export function defaultPrefs(platform: { mac: boolean; desktop: boolean }): Prefs {
  return { order: "lastViewed", maxSessions: 10, style: "list", shortcut: defaultShortcut(platform) };
}

export function parsePrefs(stored: string | null, defaults: Prefs): Prefs {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    if (parsed && typeof parsed === "object") raw = parsed as Record<string, unknown>;
  } catch {
    // Unreadable prefs fall back to the defaults.
  }
  const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  const max = Number(raw.maxSessions);
  return {
    order: pick(raw.order, ORDERS, defaults.order),
    style: pick(raw.style, STYLES, defaults.style),
    shortcut: pick(raw.shortcut, SHORTCUTS, defaults.shortcut),
    maxSessions:
      Number.isInteger(max) && max >= MIN_SESSIONS && max <= MAX_SESSIONS
        ? max
        : defaults.maxSessions,
  };
}

export function createPrefs(storage: KeyValueStorage | null, defaults: Prefs) {
  const listeners = new Set<() => void>();
  let cached: Prefs | null = null;
  let cachedRaw: string | null = null;

  function read(): string | null {
    try {
      return storage?.getItem(PREFS_KEY) ?? null;
    } catch {
      return null;
    }
  }

  function get(): Prefs {
    const raw = read();
    // The same object while nothing changed, for useSyncExternalStore.
    if (!cached || raw !== cachedRaw) {
      cached = parsePrefs(raw, defaults);
      cachedRaw = raw;
    }
    return cached;
  }

  return {
    get,
    update(change: Partial<Prefs>) {
      const next = { ...get(), ...change };
      try {
        storage?.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // Kept for this page only.
      }
      cached = next;
      cachedRaw = read();
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type PrefsStore = ReturnType<typeof createPrefs>;
