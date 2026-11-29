import { useEffect } from "react";
import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { preferences, type ToolbarPosition } from "../shared/settings";
import { messages } from "./i18n";
import { setAlwaysShowAnnotate, setToolbarPosition } from "./settingsState";

export function MarkupSettingsScreen(_props: PluginSurfaceProps) {
  // Runtime translations need Paseo 0.13; older apps get a plain note instead of a broken screen.
  const resources = messages;
  if (!resources) return <FallbackScreen />;
  return <ScreenContent resources={resources} />;
}

function FallbackScreen() {
  return (
    <View style={{ padding: 16 }}>
      <Text style={{ color: "#a1a1aa" }}>
        Toolbar position settings need Paseo 0.13 or later.
      </Text>
    </View>
  );
}

function ScreenContent({ resources }: { resources: NonNullable<typeof messages> }) {
  const settings = useSettings(preferences);
  const { t } = useTranslation(resources);
  const position: ToolbarPosition =
    settings.status === "ready" ? settings.values.toolbarPosition : "top";
  const alwaysShow = settings.status === "ready" ? settings.values.alwaysShowAnnotate : false;

  useEffect(() => {
    setToolbarPosition(position);
    setAlwaysShowAnnotate(alwaysShow);
  }, [position, alwaysShow]);

  return (
    <SettingsSection title={t("settings.title")}>
      <SettingsCard>
        <SettingsSelect
          label={t("settings.title")}
          hint={t("settings.hint")}
          value={position}
          disabled={settings.status !== "ready"}
          options={[
            { label: t("settings.top"), value: "top" },
            { label: t("settings.bottom"), value: "bottom" },
          ]}
          onValueChange={(value) => {
            if (settings.status !== "ready") return;
            void settings.save(
              { ...settings.values, toolbarPosition: value as ToolbarPosition },
              settings.revision,
            );
          }}
        />
        <SettingsSwitch
          label={t("settings.alwaysShow")}
          hint={t("settings.alwaysShowHint")}
          value={alwaysShow}
          disabled={settings.status !== "ready"}
          onValueChange={(value: boolean) => {
            if (settings.status !== "ready") return;
            void settings.save(
              { ...settings.values, alwaysShowAnnotate: value },
              settings.revision,
            );
          }}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
