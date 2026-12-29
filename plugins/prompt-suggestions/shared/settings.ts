import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DEFAULT_MODEL = "haiku";
export const DEFAULT_GENERATOR = "claude";

/**
 * `auto` uses the provider's own suggestion when Paseo exposes one and the configured model
 * otherwise; no release exposes one yet, so today `native` suggests nothing.
 */
export const MODES = ["auto", "custom", "native", "off"] as const;

const list = z.array(z.string().trim().min(1)).default([]);
const noFlag = /^[^\s-]\S*$/;

/** Host-wide settings, edited under Settings → Plugins and read live by the daemon. */
export const suggestionSettings = defineSettings({
  id: "suggestions",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Agent providers that get suggestions, such as `claude` or `codex`; empty means every one. */
    providers: list,
    /** Model of the generator; a leading dash would read as a flag. */
    model: z
      .string()
      .trim()
      .regex(noFlag, "Enter a model such as haiku")
      .default(DEFAULT_MODEL),
    /** Paseo provider that writes the suggestion. */
    generator: z.string().trim().regex(noFlag).default(DEFAULT_GENERATOR),
    mode: z.enum(MODES).default("auto"),
    /** Reasoning level of the generator; empty is the lowest one. */
    thinking: z.string().trim().regex(/^[\w-]*$/).default(""),
    /** Predict after every turn; off leaves only the on-demand command. */
    automatic: z.boolean().default(true),
    instructions: z.string().trim().max(2000).default(""),
    /** Empty follows the conversation. */
    language: z.string().trim().max(40).default(""),
    maxContextChars: z.number().int().min(500).max(30_000).default(6000),
    /** The daemon gives a hook 30 seconds. */
    timeoutSeconds: z.number().int().min(5).max(25).default(20),
    /** 0 means no limit. */
    maxPerHour: z.number().int().min(0).default(0),
    includeSubagents: z.boolean().default(false),
    excludedProviders: list,
    /** Directories, and everything under them, that get no suggestions. */
    excludedPaths: list,
    /** Never send a conversation to a provider other than the agent's own. */
    sameProviderOnly: z.boolean().default(false),
    /**
     * Lets providers without a tool-less CLI run predict through a Paseo helper agent, which
     * sends far more tokens and leaves an archived agent behind.
     */
    helperAgents: z.boolean().default(false),
  }),
});

export type SuggestionSettings = z.output<typeof suggestionSettings.schema>;

export type SkipReason =
  | "disabled"
  | "native-unavailable"
  | "provider-excluded"
  | "path-excluded"
  | "cross-provider";

/** Why an agent gets no suggestion under these settings, or null when it does. */
export function skipReason(
  settings: SuggestionSettings,
  agent: { provider: string; cwd: string },
): SkipReason | null {
  if (settings.mode === "off") return "disabled";
  if (settings.mode === "native") return "native-unavailable";
  const { providers, excludedProviders, excludedPaths } = settings;
  if (providers.length > 0 && !providers.includes(agent.provider)) return "provider-excluded";
  if (excludedProviders.includes(agent.provider)) return "provider-excluded";
  const excluded = excludedPaths.some((path) => {
    const root = path.replace(/[/\\]+$/, "");
    return (
      agent.cwd === root || agent.cwd.startsWith(`${root}/`) || agent.cwd.startsWith(`${root}\\`)
    );
  });
  if (excluded) return "path-excluded";
  if (settings.sameProviderOnly && settings.generator !== agent.provider) return "cross-provider";
  return null;
}
