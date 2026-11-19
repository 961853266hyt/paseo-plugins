import { sameSession, type SessionRef, type ViewedSession } from "./model";

export const RECENT_KEY = "session-switcher:recent";
const LIMIT = 20;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function valid(entry: unknown): entry is ViewedSession {
  if (!entry || typeof entry !== "object") return false;
  const { serverId, agentId, viewedAt } = entry as Record<string, unknown>;
  return (
    typeof serverId === "string" &&
    serverId.trim() !== "" &&
    typeof agentId === "string" &&
    agentId.trim() !== "" &&
    typeof viewedAt === "number" &&
    Number.isFinite(viewedAt)
  );
}

function parse(stored: string | null): ViewedSession[] {
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(valid).map(({ serverId, agentId, viewedAt }) => ({
      serverId,
      agentId,
      viewedAt,
    }));
  } catch {
    return [];
  }
}

function mostRecentFirst(sessions: readonly ViewedSession[]): ViewedSession[] {
  const unique: ViewedSession[] = [];
  for (const candidate of sessions) {
    if (!unique.some((existing) => sameSession(existing, candidate))) unique.push(candidate);
  }
  return unique.slice(0, LIMIT);
}

/**
 * The sessions this client viewed, most recent first, kept in its local storage like the app's
 * own per-client state.
 */
export function createRecentSessions(storage: KeyValueStorage | null) {
  // Read afresh each time: other windows of the app share this storage.
  let sessions: readonly ViewedSession[] = parse(read());
  const current = () => (storage ? (sessions = parse(read())) : sessions);

  function read(): string | null {
    try {
      return storage?.getItem(RECENT_KEY) ?? null;
    } catch {
      return null;
    }
  }

  function save(next: readonly ViewedSession[]) {
    sessions = next;
    try {
      storage?.setItem(RECENT_KEY, JSON.stringify(sessions));
    } catch {
      // Private mode or a full quota: the list still works for this page.
    }
  }

  return {
    get: (): readonly ViewedSession[] => current(),
    /** The session was opened at `viewedAt`: it moves to the front. */
    remember({ serverId, agentId }: SessionRef, viewedAt: number) {
      save(mostRecentFirst([{ serverId, agentId, viewedAt }, ...current()]));
    },
    /** The session was still on screen at `viewedAt`, as when it is left: it keeps its place. */
    markSeen(session: SessionRef, viewedAt: number) {
      const list = current();
      if (!list.some((existing) => sameSession(existing, session))) return;
      save(list.map((existing) => (sameSession(existing, session) ? { ...existing, viewedAt } : existing)));
    },
  };
}

export type RecentSessions = ReturnType<typeof createRecentSessions>;
