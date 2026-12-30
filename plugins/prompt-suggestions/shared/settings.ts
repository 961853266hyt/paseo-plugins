import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const DEFAULT_MODEL = "haiku";

/** Host-wide settings, edited under Settings → Plugins and read live by the daemon. */
export const suggestionSettings = defineSettings({
  id: "suggestions",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Agent providers that get suggestions, such as `claude` or `codex`; empty means every one. */
    providers: z.array(z.string().trim().min(1)).default([]),
    /** Passed to `claude --model`; a leading dash would read as a flag. */
    model: z
      .string()
      .trim()
      .regex(/^[^\s-]\S*$/, "Enter a model such as haiku")
      .default(DEFAULT_MODEL),
    /**
     * Trailing lines of the agent's replies to leave out of the prediction, as one case-insensitive
     * regular expression; empty keeps every line. Meant for fixed status footers an agent appends.
     */
    ignoreTrailingLines: z
      .string()
      .trim()
      .refine(isValidPattern, "Enter a valid regular expression")
      .default(""),
  }),
});

export type SuggestionSettings = z.output<typeof suggestionSettings.schema>;

export function isValidPattern(pattern: string): boolean {
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

/** The compiled `ignoreTrailingLines`, or null when it is empty. */
export function trailingLinePattern(settings: SuggestionSettings): RegExp | null {
  // An empty expression matches every line, so it must never be compiled.
  const pattern = settings.ignoreTrailingLines?.trim();
  return pattern ? new RegExp(pattern, "i") : null;
}

export function suggestsFor(settings: SuggestionSettings, provider: string): boolean {
  return settings.providers.length === 0 || settings.providers.includes(provider);
}
