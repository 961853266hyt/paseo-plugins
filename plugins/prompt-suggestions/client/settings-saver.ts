import { type SuggestionSettings, suggestionSettings } from "../shared/settings";

/** Typing pauses this long before the profile directory is saved, so a half-typed path is not. */
export const SAVE_DELAY_MS = 600;

export interface SettingsSaverOptions {
  /** The values shown now, read when a save starts so an earlier save is not undone. */
  current(): SuggestionSettings;
  save(values: SuggestionSettings): void;
}

/** Saves choices at once and typed text after a pause, without either one losing the other. */
export function createSettingsSaver({ current, save }: SettingsSaverOptions) {
  let typedDir: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Saves a directory still waiting for its pause; call it when the form closes. */
  function flush() {
    clearTimeout(timer);
    if (typedDir === null) return;
    const claudeConfigDir = typedDir;
    typedDir = null;
    save({ ...current(), claudeConfigDir });
  }

  return {
    flush,
    typeConfigDir(text: string) {
      clearTimeout(timer);
      typedDir = text.trim();
      timer = setTimeout(flush, SAVE_DELAY_MS);
    },
    choose(change: Partial<SuggestionSettings>) {
      const values = { ...current(), ...change };
      if (typedDir !== null) {
        const both = { ...values, claudeConfigDir: typedDir };
        // A half-typed path stays pending, so it cannot make this choice fail.
        if (suggestionSettings.schema.safeParse(both).success) {
          clearTimeout(timer);
          typedDir = null;
          save(both);
          return;
        }
      }
      save(values);
    },
  };
}
