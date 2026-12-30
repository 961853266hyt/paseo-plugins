import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSettingsSaver, SAVE_DELAY_MS } from "../client/settings-saver";
import type { SuggestionSettings } from "../shared/settings";

let shown: SuggestionSettings;
let saved: SuggestionSettings[];
const saver = () =>
  createSettingsSaver({ current: () => shown, save: (values) => void saved.push(values) });

beforeEach(() => {
  vi.useFakeTimers();
  shown = { providers: [], model: "haiku", claudeConfigDir: "" };
  saved = [];
});
afterEach(() => vi.useRealTimers());

test("typing saves once, after the pause, with the last text", () => {
  const form = saver();
  form.typeConfigDir("/home/me");
  vi.advanceTimersByTime(SAVE_DELAY_MS - 1);
  form.typeConfigDir(" /home/me/.claude-work ");
  vi.advanceTimersByTime(SAVE_DELAY_MS - 1);
  expect(saved).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(saved).toEqual([{ ...shown, claudeConfigDir: "/home/me/.claude-work" }]);
});

test("a choice made during the pause saves the directory with it, once", () => {
  const form = saver();
  form.typeConfigDir("/home/me/.claude-work");
  form.choose({ model: "sonnet" });
  vi.runAllTimers();
  expect(saved).toEqual([
    { providers: [], model: "sonnet", claudeConfigDir: "/home/me/.claude-work" },
  ]);
});

test("a half-typed path does not block a choice, and is saved over the new values", () => {
  const form = saver();
  form.typeConfigDir("home");
  form.choose({ model: "sonnet" });
  expect(saved).toEqual([{ ...shown, model: "sonnet" }]);
  shown = saved[0]!;
  vi.runAllTimers();
  expect(saved[1]).toEqual({ ...shown, claudeConfigDir: "home" });
});

test("closing the form saves a typed or cleared directory once", () => {
  shown = { ...shown, claudeConfigDir: "/home/me/.claude-work" };
  const form = saver();
  form.typeConfigDir("");
  form.flush();
  vi.runAllTimers();
  expect(saved).toEqual([{ ...shown, claudeConfigDir: "" }]);
});

test("closing the form with nothing typed saves nothing", () => {
  saver().flush();
  expect(saved).toEqual([]);
});
