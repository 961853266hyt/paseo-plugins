import { describe, expect, it } from "vitest";
import { createRecentSessions, RECENT_KEY, type KeyValueStorage } from "../client/recent";

function memory(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) };
}

const at = (agentId: string, serverId = "srv_1") => ({ serverId, agentId });

describe("recent sessions", () => {
  it("lists sessions most recently viewed first, once each", () => {
    const recent = createRecentSessions(memory());
    recent.remember(at("alpha"), 1);
    recent.remember(at("beta"), 2);
    recent.remember(at("alpha"), 3);
    expect(recent.get()).toEqual([
      { ...at("alpha"), viewedAt: 3 },
      { ...at("beta"), viewedAt: 2 },
    ]);
  });

  it("tells the same agent id on two hosts apart", () => {
    const recent = createRecentSessions(memory());
    recent.remember(at("alpha", "srv_1"), 1);
    recent.remember(at("alpha", "srv_2"), 2);
    expect(recent.get()).toHaveLength(2);
  });

  it("keeps only the twenty most recent sessions", () => {
    const recent = createRecentSessions(memory());
    for (let i = 0; i < 25; i++) recent.remember(at(`agent-${i}`), i);
    expect(recent.get()).toHaveLength(20);
    expect(recent.get()[0]?.agentId).toBe("agent-24");
  });

  it("saves the list, and reads what another window saved", () => {
    const storage = memory();
    const first = createRecentSessions(storage);
    const second = createRecentSessions(storage);
    first.remember(at("alpha"), 1);
    second.remember(at("beta"), 2);
    expect(first.get().map((entry) => entry.agentId)).toEqual(["beta", "alpha"]);
    expect(JSON.parse(storage.data[RECENT_KEY]!)).toHaveLength(2);
  });

  it("ignores a saved list it cannot read, and entries without a time", () => {
    expect(createRecentSessions(memory({ [RECENT_KEY]: "{not json" })).get()).toEqual([]);
    const stored = JSON.stringify([{ serverId: "srv_1", agentId: "alpha" }, { ...at("beta"), viewedAt: 5 }]);
    expect(createRecentSessions(memory({ [RECENT_KEY]: stored })).get()).toEqual([{ ...at("beta"), viewedAt: 5 }]);
  });

  it("updates the time of a session left behind without moving it", () => {
    const recent = createRecentSessions(memory());
    recent.remember(at("alpha"), 1);
    recent.remember(at("beta"), 2);
    recent.markSeen(at("alpha"), 9);
    recent.markSeen(at("gamma"), 9);
    expect(recent.get()).toEqual([
      { ...at("beta"), viewedAt: 2 },
      { ...at("alpha"), viewedAt: 9 },
    ]);
  });

  it("works without storage", () => {
    const recent = createRecentSessions(null);
    recent.remember(at("alpha"), 1);
    expect(recent.get()).toHaveLength(1);
  });
});
