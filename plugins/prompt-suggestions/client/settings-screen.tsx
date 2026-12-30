import {
  type PluginSurfaceProps,
  type SettingsState,
  usePaseo,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Text } from "react-native";
import { statusRpc } from "../shared/rpc";
import { MODES, type SuggestionSettings, suggestionSettings } from "../shared/settings";
import { useText } from "./i18n";
import {
  modelOptions,
  numberFields,
  parseTextFields,
  textFields,
  thinkingOptions,
  withCurrent,
} from "./settings-options";

type ReadySettings = Extract<SettingsState<typeof suggestionSettings.schema>, { status: "ready" }>;

const EVERY_AGENT = "every";

export function SuggestionSettingsScreen({ theme }: PluginSurfaceProps) {
  const settings = useSettings(suggestionSettings);
  const t = useText();
  const style = useMemo(() => ({ color: theme.colors.foreground }), [theme]);
  if (settings.status === "loading") return <Text style={style}>{t("settings.loading")}</Text>;
  if (settings.status !== "ready") {
    return (
      <SettingsSection title={t("settings.section")}>
        <Text style={style}>{settings.error}</Text>
        <SettingsAction
          label={t("settings.tryAgain")}
          actionLabel={t("settings.reload")}
          onPress={settings.reload}
        />
        {settings.status === "invalid" ? (
          <SettingsAction
            label={t("settings.restoreDefaults")}
            actionLabel={t("settings.reset")}
            onPress={settings.reset}
          />
        ) : null}
      </SettingsSection>
    );
  }
  return <SettingsForm settings={settings} style={style} />;
}

function SettingsForm({ settings, style }: { settings: ReadySettings; style: { color: string } }) {
  const t = useText();
  const paseo = usePaseo();
  const readStatus = useRpc(statusRpc);
  const { values } = settings;
  const providers = useQuery({
    queryKey: ["prompt-suggestions", "providers"],
    queryFn: () => paseo.providers.listAvailable(),
  });
  const models = useQuery({
    queryKey: ["prompt-suggestions", "models", values.generator],
    queryFn: () => paseo.providers.listModels(values.generator),
  });
  const status = useQuery({
    queryKey: ["prompt-suggestions", "status"],
    queryFn: () => readStatus({}),
  });
  const [drafts, setDrafts] = useState(() => textFields(values));
  const [invalid, setInvalid] = useState(false);

  const save = (patch: Partial<SuggestionSettings>) =>
    void settings.save({ ...values, ...patch }, settings.revision);
  const saveText = () => {
    const parsed = suggestionSettings.schema.safeParse({ ...values, ...parseTextFields(drafts) });
    setInvalid(!parsed.success);
    if (parsed.success) void settings.save(parsed.data, settings.revision);
  };
  // A new provider brings its own default model; the old model ID means nothing to it.
  const changeProvider = async (generator: string) => {
    if (generator === "claude") return save({ generator, model: "haiku", thinking: "" });
    const listed = (await paseo.providers.listModels(generator)).models ?? [];
    const model = listed.find((item) => item.isDefault) ?? listed[0];
    if (model) save({ generator, model: model.id, thinking: "" });
  };

  const text = (key: keyof ReturnType<typeof textFields>, hint?: string) => (
    <SettingsInput
      key={key}
      label={t(`settings.${key}`)}
      hint={hint}
      initialValue={drafts[key]}
      onChangeText={(next) => setDrafts((current) => ({ ...current, [key]: next }))}
    />
  );
  const toggle = (
    key: "automatic" | "helperAgents" | "includeSubagents" | "sameProviderOnly",
    hint?: string,
  ) => (
    <SettingsSwitch
      label={t(`settings.${key}`)}
      hint={hint}
      value={values[key]}
      disabled={settings.saving}
      onValueChange={(next) => save({ [key]: next })}
    />
  );

  const providerChoices = withCurrent(
    (providers.data?.providers ?? [])
      .filter((entry) => entry.available)
      .map((entry) => ({ label: entry.provider, value: entry.provider })),
    values.generator,
  );
  const modeLabels = {
    auto: t("settings.modeAuto"),
    custom: t("settings.modeCustom"),
    native: t("settings.modeNative"),
    off: t("settings.modeOff"),
  };
  const onlyAgents = values.providers.length === 0 ? EVERY_AGENT : values.providers.join(", ");

  return (
    <>
      <SettingsSection title={t("settings.section")}>
        <SettingsCard>
          <SettingsSelect
            label={t("settings.mode")}
            hint={t("settings.modeHint")}
            value={values.mode}
            options={MODES.map((value) => ({ value, label: modeLabels[value] }))}
            disabled={settings.saving}
            onValueChange={(mode) => save({ mode })}
          />
          <SettingsSelect
            label={t("settings.provider")}
            hint={t("settings.providerHint")}
            value={values.generator}
            options={providerChoices}
            disabled={settings.saving}
            onValueChange={(generator) => void changeProvider(generator)}
          />
          <SettingsSelect
            label={t("settings.model")}
            hint={t("settings.modelHint")}
            value={values.model}
            options={modelOptions(values, models.data?.models ?? [], t)}
            disabled={settings.saving}
            onValueChange={(model) => save({ model, thinking: "" })}
          />
          <SettingsSelect
            label={t("settings.thinking")}
            value={values.thinking}
            options={thinkingOptions(values, models.data?.models ?? [], t("settings.lowest"))}
            disabled={settings.saving}
            onValueChange={(thinking) => save({ thinking })}
          />
          {toggle("automatic", t("settings.automaticHint"))}
          {toggle("helperAgents", t("settings.helperAgentsHint"))}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("settings.privacy")}>
        <Text style={style}>{t("settings.privacyText")}</Text>
        <SettingsCard>
          <SettingsSelect
            label={t("settings.suggestFor")}
            hint={t("settings.suggestForHint")}
            value={onlyAgents}
            options={withCurrent(
              [
                { label: t("settings.allAgents"), value: EVERY_AGENT },
                { label: t("settings.claudeOnly"), value: "claude" },
              ],
              onlyAgents,
            )}
            disabled={settings.saving}
            onValueChange={(agents) => save({ providers: agents === EVERY_AGENT ? [] : [agents] })}
          />
          {toggle("sameProviderOnly", t("settings.sameProviderOnlyHint"))}
          {toggle("includeSubagents")}
          {text("excludedProviders", t("settings.excludedProvidersHint"))}
          {text("excludedPaths", t("settings.excludedPathsHint"))}
          {text("instructions")}
          {text("language", t("settings.languageHint"))}
          {numberFields.map((key) => text(key))}
          <SettingsAction
            label={t("settings.saveText")}
            actionLabel={t("settings.save")}
            disabled={settings.saving}
            onPress={saveText}
          />
        </SettingsCard>
        {invalid ? (
          <Text accessibilityRole="alert" style={style}>
            {t("settings.invalidNumber")}
          </Text>
        ) : null}
        {settings.saveError ? (
          <Text accessibilityRole="alert" style={style}>
            {settings.saveError}
          </Text>
        ) : null}
        <Text style={style}>
          {t("settings.lastRun")}: {status.data?.lastRun?.summary ?? t("settings.never")}
        </Text>
      </SettingsSection>
    </>
  );
}
