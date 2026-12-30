import { inEmptyDirectory, type Usage } from "./generate";
import { type CliRunner, cliRunner, clip, jsonLines, lastLine } from "./process";
import { userPrompt } from "./prompt";

export interface OpenCodeInput {
  transcript: string;
  model: string;
  thinking: string;
  systemPrompt: string;
  signal: AbortSignal;
  timeoutMs: number;
  command?: readonly string[];
  env?: Record<string, string>;
  onUsage?: (usage: Usage) => void;
  runner?: CliRunner;
}

const AGENT = "paseo-suggest";
/** Deleting the throwaway session must not eat into the reply's budget. */
const CLEANUP_TIMEOUT_MS = 5_000;

/** A primary agent whose every permission is denied, so no tool reaches the model. */
export function openCodeConfig(system: string, existing?: string): string {
  const base = existing ? (JSON.parse(existing) as { agent?: Record<string, unknown> }) : {};
  return JSON.stringify({
    ...base,
    agent: {
      ...base.agent,
      [AGENT]: { mode: "primary", prompt: system, permission: { "*": "deny" } },
    },
  });
}

/** The conversation goes on stdin, never in the arguments other processes can read. */
export function buildOpenCodeArgs(model: string, thinking: string): string[] {
  return [
    "run",
    "--standalone",
    "--archived",
    "--agent",
    AGENT,
    "--model",
    thinking ? `${model}#${thinking}` : model,
    "--format",
    "json",
  ];
}

export function parseOpenCodeOutput(stdout: string): {
  sessionId: string | null;
  result: { ok: true; text: string; usage?: Usage } | { ok: false; reason: string };
} {
  let sessionId: string | null = null;
  let text: string | null = null;
  let usage: Usage | undefined;
  let failure = "";
  for (const event of jsonLines(stdout)) {
    if (typeof event.sessionID === "string") sessionId = event.sessionID;
    const part = event.part as
      | {
          text?: string;
          tokens?: { input?: number; output?: number; cache?: { read?: number; write?: number } };
        }
      | undefined;
    if (event.type === "text") text = (text ?? "") + (part?.text ?? "");
    if (event.type === "tool_use") failure = "the model tried to use a tool";
    if (event.type === "step_finish" && part?.tokens) {
      const { input = 0, output = 0, cache } = part.tokens;
      usage = {
        inputTokens: input + (cache?.read ?? 0) + (cache?.write ?? 0),
        outputTokens: output,
      };
    }
    if (event.type === "error") {
      failure = clip((event.error as { message?: string } | undefined)?.message ?? "error");
    }
  }
  if (failure) return { sessionId, result: { ok: false, reason: failure } };
  if (text === null) return { sessionId, result: { ok: false, reason: "" } };
  return { sessionId, result: { ok: true, text, ...(usage ? { usage } : {}) } };
}

export async function generateWithOpenCode(input: OpenCodeInput): Promise<string | null> {
  const runner = input.runner ?? cliRunner("opencode");
  return inEmptyDirectory(async (cwd) => {
    const env = {
      ...input.env,
      OPENCODE_CONFIG_CONTENT: openCodeConfig(
        input.systemPrompt,
        input.env?.OPENCODE_CONFIG_CONTENT ?? process.env.OPENCODE_CONFIG_CONTENT,
      ),
    };
    const result = await runner({
      args: buildOpenCodeArgs(input.model, input.thinking),
      stdin: userPrompt(input.transcript),
      cwd,
      timeoutMs: input.timeoutMs,
      signal: input.signal,
      command: input.command,
      env,
    });
    const output = parseOpenCodeOutput(result.stdout);
    if (output.sessionId) {
      await runner({
        args: ["session", "delete", output.sessionId, "--standalone"],
        stdin: "",
        cwd,
        timeoutMs: CLEANUP_TIMEOUT_MS,
        signal: new AbortController().signal,
        command: input.command,
        env,
      });
    }
    if (input.signal.aborted) return null;
    if (result.exitCode === 0 && output.result.ok) {
      if (output.result.usage) input.onUsage?.(output.result.usage);
      return output.result.text;
    }
    const reason = output.result.ok ? "" : output.result.reason;
    throw new Error(
      `opencode run failed (exit ${result.exitCode ?? "none"}): ${reason || lastLine(result.stderr) || "no output"}`,
    );
  });
}
