import { describe, expect, it } from "vitest";
import { createPrefs, defaultPrefs, parsePrefs, PREFS_KEY } from "../client/prefs";

const DEFAULTS = defaultPrefs({ mac: true, desktop: false });

describe("prefs", () => {
  it("opens with Option+Tab on a Mac, Ctrl+Tab in the Windows and Linux desktop app, Alt+Tab in their browsers", () => {
    expect(defaultPrefs({ mac: true, desktop: true }).shortcut).toBe("alt");
    expect(defaultPrefs({ mac: false, desktop: true }).shortcut).toBe("ctrl");
    expect(defaultPrefs({ mac: false, desktop: false }).shortcut).toBe("alt");
  });

  it("falls back to the default for each value it cannot use", () => {
    expect(parsePrefs(JSON.stringify({ order: "random", style: "wheel", maxSessions: 99, shortcut: "meta" }), DEFAULTS)).toEqual({
      ...DEFAULTS,
      style: "wheel",
    });
    expect(parsePrefs("{oops", DEFAULTS)).toEqual(DEFAULTS);
    expect(parsePrefs(JSON.stringify({ maxSessions: 15 }), DEFAULTS).maxSessions).toBe(15);
    expect(parsePrefs(JSON.stringify({ maxSessions: 1 }), DEFAULTS).maxSessions).toBe(DEFAULTS.maxSessions);
  });

  it("saves changes, tells subscribers and keeps the same object until something changes", () => {
    const data: Record<string, string> = {};
    const prefs = createPrefs({ getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) }, DEFAULTS);
    let calls = 0;
    prefs.subscribe(() => calls++);
    const before = prefs.get();
    expect(prefs.get()).toBe(before);
    prefs.update({ style: "depth" });
    expect(prefs.get().style).toBe("depth");
    expect(prefs.get()).toBe(prefs.get());
    expect(JSON.parse(data[PREFS_KEY]!).style).toBe("depth");
    expect(calls).toBe(1);
  });
});
