import { describe, expect, test, vi } from "vitest";
import { generate, resolveTarget } from "../server/backends";
import { suggestionSettings } from "../shared/settings";

const settings = (values: object = {}) => suggestionSettings.schema.parse(values);

function paseo(providers: Record<string, unknown>, helper: Record<string, unknown> = {}) {
  const create = vi.fn(async () => ({
    waitForFinish: async () => ({ status: "idle", lastMessage: "run the tests", final: null }),
    archive: vi.fn(async () => ({})),
    ...helper,
  }));
  const api = {
    config: { get: async () => ({ config: { providers } }) },
    providers: {
      listModels: async () => ({
        models: [{ id: "m", thinkingOptions: [{ id: "medium" }, { id: "low" }] }],
      }),
    },
    agents: { create },
  };
  return { api: api as unknown as Parameters<typeof generate>[0], create };
}

const request = (values: object) => ({
  transcript: "User: hi",
  settings: settings(values),
  timeoutMs: 1000,
  signal: new AbortController().signal,
});

describe("resolveTarget", () => {
  test("knows the providers with a tool-less CLI", () => {
    expect(resolveTarget({}, "codex")).toEqual({ family: "codex" });
    expect(resolveTarget({}, "pi")).toEqual({ family: null });
  });

  test("gives a custom provider its base family, command and environment", () => {
    const providers = {
      local: { extends: "claude", command: ["/opt/claude", "--x"], env: { BASE: "http://l" } },
    };
    expect(resolveTarget(providers, "local")).toEqual({
      family: "claude",
      command: ["/opt/claude", "--x"],
      env: { BASE: "http://l" },
    });
  });

  test("refuses a disabled provider", () => {
    expect(resolveTarget({ claude: { enabled: false } }, "claude")).toBeNull();
  });
});

describe("generate", () => {
  test("never calls a disabled provider, nor falls back to another", async () => {
    const { api, create } = paseo({ claude: { enabled: false } });
    await expect(generate(api, request({}))).rejects.toThrow("disabled in Paseo");
    expect(create).not.toHaveBeenCalled();
  });

  test("creates no helper agent without permission", async () => {
    const { api, create } = paseo({});
    await expect(generate(api, request({ generator: "pi", model: "m" }))).rejects.toThrow(
      "helper agent",
    );
    expect(create).not.toHaveBeenCalled();
  });

  test("runs an allowed helper in the background, without tools, at the lowest reasoning", async () => {
    const archive = vi.fn(async () => ({}));
    const { api, create } = paseo({}, { archive });
    const values = { generator: "pi", model: "m", helperAgents: true };
    await expect(generate(api, request(values))).resolves.toBe("run the tests");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        background: true,
        config: expect.objectContaining({
          provider: "pi/m",
          thinkingOptionId: "low",
          toolPolicy: { preapproved: [], unmatched: "deny" },
        }),
      }),
    );
    expect(archive).toHaveBeenCalled();
  });

  test("archives the helper of a quota or provider failure", async () => {
    const archive = vi.fn(async () => ({}));
    const { api } = paseo(
      {},
      { archive, waitForFinish: async () => ({ status: "error", error: "quota exhausted" }) },
    );
    const values = { generator: "pi", model: "m", helperAgents: true };
    await expect(generate(api, request(values))).rejects.toThrow("quota exhausted");
    expect(archive).toHaveBeenCalled();
  });
});
