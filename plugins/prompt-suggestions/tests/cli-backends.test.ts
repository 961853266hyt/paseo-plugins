import { describe, expect, test } from "vitest";
import { buildCodexArgs, generateWithCodex, parseCodexOutput } from "../server/codex";
import {
  buildOpenCodeArgs,
  generateWithOpenCode,
  openCodeConfig,
  parseOpenCodeOutput,
} from "../server/opencode";
import type { CliResult, CliRun, CliRunner } from "../server/process";

const base = {
  transcript: "User: secret plan",
  model: "m",
  thinking: "",
  systemPrompt: "predict",
  timeoutMs: 1000,
  signal: new AbortController().signal,
};

const lines = (...events: object[]) => events.map((event) => JSON.stringify(event)).join("\n");
const ok = (stdout: string): CliResult => ({ stdout, stderr: "", exitCode: 0 });

function recorder(reply: (run: CliRun) => CliResult) {
  const runs: CliRun[] = [];
  const runner: CliRunner = async (run) => {
    runs.push(run);
    return reply(run);
  };
  return { runs, runner };
}

describe("codex", () => {
  const message = lines(
    { type: "item.completed", item: { type: "agent_message", text: "run the tests" } },
    { type: "turn.completed", usage: { input_tokens: 4000, output_tokens: 8 } },
  );

  test("runs ephemeral and read-only, with MCP servers and known tool features off", () => {
    const args = buildCodexArgs({
      model: "m",
      thinking: "",
      instructionsFile: "/tmp/i.md",
      features: new Set(["shell_tool", "plugins"]),
      mcpServers: ["github"],
    });
    expect(args).toEqual(expect.arrayContaining(["--ephemeral", "read-only"]));
    expect(args).toContain("mcp_servers.github.enabled=false");
    expect(args).toContain('model_reasoning_effort="low"');
    expect(args.filter((arg, i) => args[i - 1] === "--disable")).toEqual(["shell_tool", "plugins"]);
    expect(args.at(-1)).toBe("-");
  });

  test("sends the conversation on stdin and reports usage", async () => {
    const { runs, runner } = recorder((run) =>
      run.args[0] === "exec" ? ok(message) : ok(run.args[0] === "mcp" ? "[]" : "shell_tool x y"),
    );
    let usage;
    const text = await generateWithCodex({ ...base, runner, onUsage: (u) => (usage = u) });
    expect(text).toBe("run the tests");
    expect(usage).toEqual({ inputTokens: 4000, outputTokens: 8 });
    expect(runs[2]!.stdin).toContain("secret plan");
    expect(runs.flatMap((run) => run.args).join(" ")).not.toContain("secret plan");
  });

  test.each([
    ["the servers cannot be listed", { stdout: "", stderr: "", exitCode: 1 }],
    ["a server cannot be named in an override", ok('[{"name":"a.b"}]')],
  ])("predicts nothing when %s", async (_, listing) => {
    const { runs, runner } = recorder((run) => (run.args[0] === "mcp" ? listing : ok("")));
    await expect(generateWithCodex({ ...base, runner })).rejects.toThrow("MCP");
    expect(runs.some((run) => run.args[0] === "exec")).toBe(false);
  });

  test("reports a failed turn, such as an exhausted quota", () => {
    expect(parseCodexOutput(lines({ type: "turn.failed", error: { message: "quota" } }))).toEqual({
      ok: false,
      reason: "quota",
    });
  });
});

describe("opencode", () => {
  const reply = lines(
    { type: "step_start", sessionID: "ses_1" },
    { type: "text", sessionID: "ses_1", part: { text: "run the tests" } },
    { type: "step_finish", sessionID: "ses_1", part: { tokens: { input: 300, output: 5 } } },
  );

  test("denies every permission and keeps the config already there", () => {
    const config = JSON.parse(openCodeConfig("predict", '{"model":"x","agent":{"mine":{}}}'));
    expect(config.model).toBe("x");
    expect(config.agent.mine).toEqual({});
    expect(config.agent["paseo-suggest"].permission).toEqual({ "*": "deny" });
  });

  test("adds the reasoning variant to the model", () => {
    expect(buildOpenCodeArgs("p/m", "high")).toContain("p/m#high");
  });

  test("sends the conversation on stdin and deletes the session afterwards", async () => {
    const { runs, runner } = recorder(() => ok(reply));
    await expect(generateWithOpenCode({ ...base, runner })).resolves.toBe("run the tests");
    expect(runs[0]!.stdin).toContain("secret plan");
    expect(runs[0]!.args.join(" ")).not.toContain("secret plan");
    expect(runs[1]!.args.slice(0, 3)).toEqual(["session", "delete", "ses_1"]);
  });

  test("reports an exhausted free quota", () => {
    const output = parseOpenCodeOutput(
      lines({ type: "error", sessionID: "s", error: { message: "Free usage limit reached" } }),
    );
    expect(output.result).toEqual({ ok: false, reason: "Free usage limit reached" });
  });
});
