import type { PluginHookContext } from "@getpaseo/plugin/server";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Usage } from "./generate";
import { userPrompt } from "./prompt";

export interface HelperInput {
  provider: string;
  model: string;
  thinking: string;
  systemPrompt: string;
  transcript: string;
  timeoutMs: number;
  signal: AbortSignal;
  onUsage?: (usage: Usage) => void;
}

const LOWEST = ["off", "none", "minimal", "low"];

/** A provider's own default is often a medium level, which a ten-word reply does not need. */
async function lowestThinking(
  paseo: PluginHookContext["paseo"],
  { provider, model }: HelperInput,
): Promise<string> {
  const { models = [] } = await paseo.providers.listModels(provider);
  const offered = models.find((item) => item.id === model)?.thinkingOptions ?? [];
  return LOWEST.find((id) => offered.some((option) => option.id === id)) ?? "";
}

/**
 * The only way to reach an arbitrary Paseo provider: a background agent, in an empty directory,
 * with every tool request denied, archived as soon as it answers. Background agents are skipped by
 * this plugin's own hooks, so a prediction never triggers another one.
 */
export async function generateWithHelperAgent(
  paseo: PluginHookContext["paseo"],
  input: HelperInput,
): Promise<string | null> {
  const cwd = join(tmpdir(), "paseo-prompt-suggestions-helper");
  await mkdir(cwd, { recursive: true });
  const thinking = input.thinking || (await lowestThinking(paseo, input));
  if (input.signal.aborted) return null;
  const helper = await paseo.agents.create({
    cwd,
    background: true,
    title: "Prompt suggestion",
    config: {
      provider: `${input.provider}/${input.model}`,
      ...(thinking ? { thinkingOptionId: thinking } : {}),
      systemPrompt: input.systemPrompt,
      toolPolicy: { preapproved: [], unmatched: "deny" },
    },
    prompt: userPrompt(input.transcript),
  });
  const stop = () => void helper.archive().catch(() => undefined);
  input.signal.addEventListener("abort", stop, { once: true });
  try {
    if (input.signal.aborted) return null;
    const result = await helper.waitForFinish(input.timeoutMs);
    if (input.signal.aborted) return null;
    if (result.status !== "idle") {
      throw new Error(`Helper agent ended as ${result.status}: ${result.error ?? "no reply"}`);
    }
    const usage = result.final?.lastUsage;
    if (usage?.outputTokens !== undefined) {
      input.onUsage?.({
        inputTokens: (usage.inputTokens ?? 0) + (usage.cachedInputTokens ?? 0),
        outputTokens: usage.outputTokens ?? 0,
      });
    }
    return result.lastMessage;
  } finally {
    input.signal.removeEventListener("abort", stop);
    await helper.archive().catch(() => undefined);
  }
}
