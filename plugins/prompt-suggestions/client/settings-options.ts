import type { SuggestionSettings } from "../shared/settings";
import type { TextKey } from "./i18n";

interface Option {
  label: string;
  value: string;
}

export interface CatalogModel {
  id: string;
  label: string;
  isDefault?: boolean;
  isSelectable?: boolean;
  thinkingOptions?: ReadonlyArray<{ id: string; label: string }>;
}

/** A saved value stays visible even when the catalog no longer lists it. */
export function withCurrent(options: Option[], current: string): Option[] {
  return options.some((option) => option.value === current)
    ? options
    : [...options, { label: current, value: current }];
}

/** The provider's catalog, led for Claude by the aliases that follow each family's newest model. */
export function modelOptions(
  values: SuggestionSettings,
  models: readonly CatalogModel[],
  t: (key: TextKey) => string,
): Option[] {
  const aliases: Option[] =
    values.generator === "claude"
      ? [
          { label: t("settings.latestHaiku"), value: "haiku" },
          { label: t("settings.latestSonnet"), value: "sonnet" },
          { label: t("settings.latestOpus"), value: "opus" },
        ]
      : [];
  const listed = models
    // 1M-context variants cost more and gain nothing on a short transcript.
    .filter((model) => model.isSelectable !== false && !model.id.endsWith("[1m]"))
    .map((model) => ({ label: model.label, value: model.id }));
  return withCurrent([...aliases, ...listed], values.model);
}

export function thinkingOptions(
  values: SuggestionSettings,
  models: readonly CatalogModel[],
  lowest: string,
): Option[] {
  const offered = models.find((model) => model.id === values.model)?.thinkingOptions ?? [];
  return withCurrent(
    [
      { label: lowest, value: "" },
      ...offered
        .filter((option) => option.id !== "off" && option.id !== "default")
        .map((option) => ({ label: option.label, value: option.id })),
    ],
    values.thinking,
  );
}

export const numberFields = ["maxContextChars", "timeoutSeconds", "maxPerHour"] as const;

export function textFields(values: SuggestionSettings) {
  return {
    excludedProviders: values.excludedProviders.join(", "),
    excludedPaths: values.excludedPaths.join(", "),
    instructions: values.instructions,
    language: values.language,
    maxContextChars: String(values.maxContextChars),
    timeoutSeconds: String(values.timeoutSeconds),
    maxPerHour: String(values.maxPerHour),
  };
}

const list = (text: string) =>
  text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** An empty or unreadable number becomes NaN, which the settings schema rejects. */
export function parseTextFields(drafts: ReturnType<typeof textFields>) {
  const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));
  return {
    excludedProviders: list(drafts.excludedProviders),
    excludedPaths: list(drafts.excludedPaths),
    instructions: drafts.instructions,
    language: drafts.language,
    maxContextChars: number(drafts.maxContextChars),
    timeoutSeconds: number(drafts.timeoutSeconds),
    maxPerHour: number(drafts.maxPerHour),
  };
}
