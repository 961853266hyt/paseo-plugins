import type { PluginHookContext } from "@getpaseo/plugin/server";
import type { SuggestionSettings } from "../shared/settings";
import { generateWithCodex } from "./codex";
import { generateSuggestion, type Usage } from "./generate";
import { generateWithHelperAgent } from "./helper-agent";
import { generateWithOpenCode } from "./opencode";
import { systemPrompt } from "./prompt";

/** Providers whose CLI can answer once without tools or a saved session. */
export type Family = "claude" | "codex" | "opencode";
const FAMILIES: ReadonlySet<string> = new Set<Family>(["claude", "codex", "opencode"]);

export interface Target {
  family: Family | null;
  command?: string[];
  env?: Record<string, string>;
}

/** A custom provider inherits the built-in one it `extends`, with its own command and env. */
export function resolveTarget(
  providers: Record<string, unknown>,
  provider: string,
): Target | null {
  const entry = (providers[provider] ?? {}) as {
    extends?: unknown;
    command?: unknown;
    env?: unknown;
    enabled?: unknown;
  };
  if (entry.enabled === false) return null;
  const base = typeof entry.extends === "string" ? entry.extends : provider;
  const command =
    Array.isArray(entry.command) && entry.command.every((part) => typeof part === "string")
      ? (entry.command as string[])
      : undefined;
  return {
    family: FAMILIES.has(base) ? (base as Family) : null,
    ...(command?.length ? { command } : {}),
    ...(entry.env ? { env: entry.env as Record<string, string> } : {}),
  };
}

export interface BackendRequest {
  transcript: string;
  settings: SuggestionSettings;
  timeoutMs: number;
  signal: AbortSignal;
  onUsage?: (usage: Usage) => void;
}

/**
 * One prediction with exactly the configured provider and model. There is no fallback: when they
 * cannot be used, this throws and nothing is suggested.
 */
export async function generate(paseo: PluginHookContext["paseo"], request: BackendRequest): Promise<string | null> {
  const { settings } = request;
  const { config } = await paseo.config.get();
  const target = resolveTarget(config.providers, settings.generator);
  if (!target) throw new Error(`Provider "${settings.generator}" is disabled in Paseo`);
  const input = {
    transcript: request.transcript,
    model: settings.model,
    thinking: settings.thinking,
    systemPrompt: systemPrompt(settings),
    timeoutMs: request.timeoutMs,
    signal: request.signal,
    command: target.command,
    env: target.env,
    onUsage: request.onUsage,
  };
  switch (target.family) {
    case "claude":
      return generateSuggestion(input);
    case "codex":
      return generateWithCodex(input);
    case "opencode":
      return generateWithOpenCode(input);
    default:
      if (!settings.helperAgents) {
        throw new Error(
          `Provider "${settings.generator}" needs a Paseo helper agent, which is turned off in the settings`,
        );
      }
      return generateWithHelperAgent(paseo, { ...input, provider: settings.generator });
  }
}
