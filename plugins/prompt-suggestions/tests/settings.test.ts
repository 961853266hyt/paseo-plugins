import { describe, expect, test } from "vitest";
import { skipReason, suggestionSettings } from "../shared/settings";

describe("suggestion settings", () => {
  test("default to every provider and Haiku, as before settings existed", () => {
    expect(suggestionSettings.schema.parse({})).toMatchObject({
      providers: [],
      model: "haiku",
      generator: "claude",
      mode: "auto",
      automatic: true,
      helperAgents: false,
    });
  });

  test("reject a model that would read as a flag or split into two arguments", () => {
    expect(suggestionSettings.schema.safeParse({ model: "--bare" }).success).toBe(false);
    expect(suggestionSettings.schema.safeParse({ model: "claude haiku" }).success).toBe(false);
    expect(suggestionSettings.schema.parse({ model: " claude-haiku-4-5 " }).model).toBe(
      "claude-haiku-4-5",
    );
  });

  const skip = (values: object, provider = "opencode", cwd = "/work/repo") =>
    skipReason(suggestionSettings.schema.parse(values), { provider, cwd });

  test("suggest for every provider when none is listed", () => {
    expect(skip({})).toBeNull();
    expect(skip({ providers: ["claude"] }, "claude")).toBeNull();
    expect(skip({ providers: ["claude"] }, "codex")).toBe("provider-excluded");
    expect(skip({ excludedProviders: ["codex"] }, "codex")).toBe("provider-excluded");
  });

  test("leave out excluded directories and what is under them, not their namesakes", () => {
    expect(skip({ excludedPaths: ["/work/repo/"] })).toBe("path-excluded");
    expect(skip({ excludedPaths: ["/work"] })).toBe("path-excluded");
    expect(skip({ excludedPaths: ["/work/rep"] })).toBeNull();
  });

  test("keep a conversation on its own provider when asked to", () => {
    expect(skip({ sameProviderOnly: true }, "codex")).toBe("cross-provider");
    expect(skip({ sameProviderOnly: true }, "claude")).toBeNull();
  });

  test("suggest nothing when off, or native only while no provider exposes its own", () => {
    expect(skip({ mode: "off" })).toBe("disabled");
    expect(skip({ mode: "native" }, "claude")).toBe("native-unavailable");
    expect(skip({ mode: "custom" })).toBeNull();
  });
});
