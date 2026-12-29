import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { inEmptyDirectory, type Usage } from "./generate";
import { type CliRunner, cliRunner, clip, jsonLines, lastLine } from "./process";
import { userPrompt } from "./prompt";

export interface CodexInput {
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

/** Each of these adds tools or context to the prompt; only the ones a release knows are passed. */
const UNWANTED_FEATURES = [
  "apps",
  "browser_use",
  "browser_use_external",
  "computer_use",
  "shell_tool",
  "unified_exec",
  "multi_agent",
  "multi_agent_v2",
  "plugins",
  "image_generation",
  "hooks",
  "memories",
  "goals",
  "tool_suggest",
  "in_app_browser",
  "skill_mcp_dependency_install",
];

const CONFIG_OVERRIDES = [
  "project_doc_max_bytes=0",
  'approval_policy="never"',
  'web_search="disabled"',
  "include_environment_context=false",
  "include_permissions_instructions=false",
  "include_apps_instructions=false",
  "include_collaboration_mode_instructions=false",
  "skills.include_instructions=false",
  "skills.bundled.enabled=false",
  "tools.experimental_request_user_input.enabled=false",
  "tools.update_plan.enabled=false",
];

/**
 * Ephemeral, read-only `codex exec` with the user's sign-in and model providers. Instructions are
 * replaced by the prediction prompt, and project docs, MCP servers and tools are turned off.
 */
export function buildCodexArgs(options: {
  model: string;
  thinking: string;
  instructionsFile: string;
  features: ReadonlySet<string>;
  mcpServers: readonly string[];
}): string[] {
  const config = [
    ...CONFIG_OVERRIDES,
    `model_reasoning_effort=${JSON.stringify(options.thinking || "low")}`,
    `model_instructions_file=${JSON.stringify(options.instructionsFile)}`,
    ...options.mcpServers.map((name) => `mcp_servers.${name}.enabled=false`),
  ];
  return [
    "exec",
    "--ephemeral",
    "--ignore-rules",
    "--skip-git-repo-check",
    "--sandbox",
    "read-only",
    "--json",
    "--model",
    options.model,
    ...config.flatMap((entry) => ["-c", entry]),
    ...UNWANTED_FEATURES.filter((name) => options.features.has(name)).flatMap((name) => [
      "--disable",
      name,
    ]),
    "-",
  ];
}

export function parseCodexOutput(
  stdout: string,
): { ok: true; text: string; usage?: Usage } | { ok: false; reason: string } {
  let text: string | null = null;
  let usage: Usage | undefined;
  let failure = "";
  for (const event of jsonLines(stdout)) {
    const item = event.item as { type?: string; text?: string } | undefined;
    if (event.type === "item.completed" && item?.type === "agent_message") text = item.text ?? "";
    if (event.type === "item.completed" && item?.type?.includes("tool")) {
      return { ok: false, reason: "the model tried to use a tool" };
    }
    if (event.type === "turn.completed") {
      const raw = event.usage as { input_tokens?: number; output_tokens?: number } | undefined;
      if (raw) usage = { inputTokens: raw.input_tokens ?? 0, outputTokens: raw.output_tokens ?? 0 };
    }
    if (event.type === "turn.failed") {
      failure = clip((event.error as { message?: string } | undefined)?.message ?? "turn failed");
    }
  }
  if (failure) return { ok: false, reason: failure };
  if (text === null) return { ok: false, reason: "" };
  return { ok: true, text, ...(usage ? { usage } : {}) };
}

export async function generateWithCodex(input: CodexInput): Promise<string | null> {
  const runner = input.runner ?? cliRunner("codex");
  return inEmptyDirectory(async (cwd) => {
    const deadline = Date.now() + input.timeoutMs;
    const run = async (args: string[], stdin = "") => {
      const result = await runner({
        args,
        stdin,
        cwd,
        timeoutMs: Math.max(1, deadline - Date.now()),
        signal: input.signal,
        command: input.command,
        env: input.env,
      });
      return result;
    };

    // Both listings are local and cost no inference.
    const features = await run(["features", "list"]);
    const servers = await run(["mcp", "list", "--json"]);
    if (input.signal.aborted) return null;
    const instructionsFile = join(cwd, "instructions.md");
    await writeFile(instructionsFile, input.systemPrompt);
    const result = await run(
      buildCodexArgs({
        model: input.model,
        thinking: input.thinking,
        instructionsFile,
        features: new Set(features.stdout.split("\n").map((line) => line.split(/\s+/)[0] ?? "")),
        mcpServers: mcpServerNames(servers),
      }),
      userPrompt(input.transcript),
    );
    if (input.signal.aborted) return null;
    const output = parseCodexOutput(result.stdout);
    if (result.exitCode === 0 && output.ok) {
      if (output.usage) input.onUsage?.(output.usage);
      return output.text;
    }
    const reason = output.ok ? "" : output.reason;
    throw new Error(
      `codex exec failed (exit ${result.exitCode ?? "none"}): ${reason || lastLine(result.stderr) || "no output"}`,
    );
  });
}

/** Fails closed: a server that cannot be named could not be turned off. */
function mcpServerNames(result: { stdout: string; exitCode: number | null }): string[] {
  if (result.exitCode !== 0) throw new Error("Could not list Codex MCP servers to turn them off");
  const servers = JSON.parse(result.stdout) as Array<{ name: string }>;
  return servers.map(({ name }) => {
    if (!/^[\w-]+$/.test(name)) throw new Error(`Cannot turn off Codex MCP server "${name}"`);
    return name;
  });
}
