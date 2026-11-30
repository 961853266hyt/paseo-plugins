import { useEffect } from "react";
import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { preferences } from "../shared/settings";
import { english, messages, type TextKey } from "./i18n";
import { setDirectAnnotate } from "./settingsState";

type Text = (key: TextKey) => string;

export function MarkupSettingsScreen(_props: PluginSurfaceProps) {
  // Runtime translations need Paseo 0.13; older apps show the English text.
  return messages ? <TranslatedScreen /> : <Screen t={(key) => english(key)} />;
}

function TranslatedScreen() {
  const { t } = useTranslation(messages!);
  return <Screen t={(key) => t(key)} />;
}

function Screen({ t }: { t: Text }) {
  const settings = useSettings(preferences);
  const direct = settings.status === "ready" ? settings.values.directAnnotate : false;

  useEffect(() => setDirectAnnotate(direct), [direct]);

  return (
    <SettingsSection title={t("settings.viewer")}>
      <SettingsCard>
        <SettingsSwitch
          label={t("settings.directAnnotate")}
          value={direct}
          disabled={settings.status !== "ready"}
          onValueChange={(value: boolean) => {
            if (settings.status !== "ready") return;
            void settings.save({ ...settings.values, directAnnotate: value }, settings.revision);
          }}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
