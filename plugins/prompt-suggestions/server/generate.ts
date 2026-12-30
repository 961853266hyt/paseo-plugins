import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CliResult, type CliRun, cliRunner, clip, lastLine } from "./process";
import { SYSTEM_PROMPT, userPrompt } from "./prompt";

/**
 * Default budget for one suggestion, time spent waiting for a free slot included. Below the
 * daemon's 30 second hook timeout, so a slow model never outlives its hook.
 */
export const GENERATION_TIMEOUT_MS = 20_000;

export type ClaudeRun = CliRun;
export type ClaudeRunResult = CliResult;
export type ClaudeRunner = (run: ClaudeRun) => Promise<ClaudeRunResult>;
export const runClaude: ClaudeRunner = cliRunner("claude");

/** The CLI ran but gave no answer: not installed, signed out, rate limited, timed out. */
export class ClaudeRunError extends Error {
  readonly exitCode: number | null;
  readonly detail: string;

  constructor(exitCode: number | null, detail: string) {
    super(`claude -p failed (exit ${exitCode ?? "none"}): ${detail}`);
    this.name = "ClaudeRunError";
    this.exitCode = exitCode;
    this.detail = detail;
  }
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface GenerateInput {
  transcript: string;
  model: string;
  signal: AbortSignal;
  /** What is left of the budget; defaults to all of it. */
  timeoutMs?: number;
  runner?: ClaudeRunner;
  systemPrompt?: string;
  /** Effort level; empty is the lowest one. */
  thinking?: string;
  command?: readonly string[];
  env?: Record<string, string>;
  onUsage?: (usage: Usage) => void;
}

/** Runs `use` in an empty directory, so a CLI finds no project instructions or configuration. */
export async function inEmptyDirectory<T>(use: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await mkdtemp(join(tmpdir(), "paseo-prompt-suggestions-"));
  try {
    return await use(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/**
 * Raw reply text from the model, or null when the run was aborted. Throws `ClaudeRunError` when
 * the CLI produced no answer, so the reason reaches the plugin log.
 */
export async function generateSuggestion(input: GenerateInput): Promise<string | null> {
  const runner = input.runner ?? runClaude;
  return inEmptyDirectory(async (cwd) => {
    const result = await runner({
      args: buildClaudeArgs(input.model, input.systemPrompt, input.thinking),
      stdin: userPrompt(input.transcript),
      cwd,
      timeoutMs: input.timeoutMs ?? GENERATION_TIMEOUT_MS,
      signal: input.signal,
      command: input.command,
      env: input.env,
    });
    if (input.signal.aborted) return null;
    const output = parseClaudeOutput(result.stdout);
    if (result.exitCode === 0 && output.ok) {
      if (output.usage) input.onUsage?.(output.usage);
      return output.text;
    }
    const reason = output.ok ? "" : output.reason;
    throw new ClaudeRunError(result.exitCode, reason || lastLine(result.stderr) || "no output");
  });
}

/**
 * Headless, tool-less Claude Code run: no MCP servers, hooks, skills or saved session, so the
 * prediction never acts and never touches the user's conversation. No CLAUDE.md, rules or memory
 * files either, so the user's personal instructions stay out of the prompt. Settings still load:
 * their `env` and `apiKeyHelper` are how some users sign in or reach Bedrock, Vertex, a gateway or
 * a proxy, which `--setting-sources ""` and `--bare` would drop. The flag set follows PromptKit
 * (MIT, github.com/hungcuong9125/paseo-prompt-kit).
 */
export function buildClaudeArgs(model: string, system = SYSTEM_PROMPT, thinking = ""): string[] {
  return [
    "-p",
    "--model",
    model,
    "--system-prompt",
    system,
    "--tools",
    "",
    "--disallowedTools",
    "*",
    "--strict-mcp-config",
    "--settings",
    JSON.stringify({ disableAllHooks: true, env: { CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" } }),
    "--disable-slash-commands",
    "--no-session-persistence",
    "--output-format",
    "json",
    // Without it Haiku spends hundreds of thinking tokens on a ten-word reply.
    "--effort",
    thinking || "low",
  ];
}

interface ClaudeJsonResult {
  is_error?: unknown;
  subtype?: unknown;
  stop_reason?: unknown;
  result?: unknown;
  usage?: Record<string, unknown>;
}

export type ClaudeOutput =
  | { ok: true; text: string; usage?: Usage }
  | { ok: false; reason: string };

/** `claude -p --output-format json` prints one result object; errors also print one. */
export function parseClaudeOutput(stdout: string): ClaudeOutput {
  const start = stdout.indexOf("{");
  if (start === -1) return { ok: false, reason: "" };
  let parsed: ClaudeJsonResult;
  try {
    parsed = JSON.parse(stdout.slice(start)) as ClaudeJsonResult;
  } catch {
    return { ok: false, reason: "unreadable JSON output" };
  }
  const subtype = typeof parsed.subtype === "string" ? parsed.subtype : "";
  const result = typeof parsed.result === "string" ? parsed.result : null;
  if (parsed.is_error === true || subtype.startsWith("error")) {
    return { ok: false, reason: clip(result ?? (subtype || "error result")) };
  }
  if (parsed.stop_reason === "max_tokens") return { ok: false, reason: "reply cut off" };
  if (result === null) return { ok: false, reason: "result missing" };
  const usage = readUsage(parsed.usage);
  return { ok: true, text: result, ...(usage ? { usage } : {}) };
}

function readUsage(usage: Record<string, unknown> | undefined): Usage | null {
  if (!usage) return null;
  const count = (key: string) => (typeof usage[key] === "number" ? (usage[key] as number) : 0);
  return {
    inputTokens:
      count("input_tokens") +
      count("cache_creation_input_tokens") +
      count("cache_read_input_tokens"),
    outputTokens: count("output_tokens"),
  };
}
