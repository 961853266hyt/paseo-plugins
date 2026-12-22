import { describe, expect, test } from "vitest";
import { suggestionSettings, suggestsFor } from "../shared/settings";

describe("suggestion settings", () => {
  test("default to every provider and Haiku, as before settings existed", () => {
    expect(suggestionSettings.schema.parse({})).toEqual({
      providers: [],
      model: "haiku",
      ignoreTrailingLines: "",
    });
  });

  test("reject a model that would read as a flag or split into two arguments", () => {
    expect(suggestionSettings.schema.safeParse({ model: "--bare" }).success).toBe(false);
    expect(suggestionSettings.schema.safeParse({ model: "claude haiku" }).success).toBe(false);
    expect(suggestionSettings.schema.parse({ model: " claude-haiku-4-5 " }).model).toBe(
      "claude-haiku-4-5",
    );
  });

  test("suggest for every provider when none is listed", () => {
    expect(suggestsFor({ providers: [], model: "haiku", ignoreTrailingLines: "" }, "opencode")).toBe(true);
    expect(suggestsFor({ providers: ["claude"], model: "haiku", ignoreTrailingLines: "" }, "claude")).toBe(true);
    expect(suggestsFor({ providers: ["claude"], model: "haiku", ignoreTrailingLines: "" }, "codex")).toBe(false);
  });

  test("accept a valid trailing-line pattern and reject an invalid one", () => {
    expect(suggestionSettings.schema.parse({ ignoreTrailingLines: " ^Status: \\w+$ " })).toMatchObject({
      ignoreTrailingLines: "^Status: \\w+$",
    });
    expect(suggestionSettings.schema.safeParse({ ignoreTrailingLines: "(" }).success).toBe(false);
  });
});
