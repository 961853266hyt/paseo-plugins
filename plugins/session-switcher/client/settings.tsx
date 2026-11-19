import { SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { useCallback, useSyncExternalStore } from "react";
import { View } from "react-native";
import { useTranslation } from "@getpaseo/plugin/client";
import { messages } from "./i18n";
import { MAX_SESSIONS, MIN_SESSIONS, ORDERS, STYLES, type SwitcherOrder, type SwitcherStyle } from "./model";
import { SHORTCUTS, type SwitcherShortcut } from "./prefs";
import type { Switcher } from "./switcher";

const SESSION_COUNTS = Array.from({ length: MAX_SESSIONS - MIN_SESSIONS + 1 }, (_, offset) => {
  const value = String(MIN_SESSIONS + offset);
  return { value, label: value };
});

export function makeSettings(switcher: Switcher) {
  const { prefs, platform } = switcher;
  const shortcutLabel = (shortcut: SwitcherShortcut) =>
    shortcut === "ctrl" ? "Ctrl+Tab" : platform.mac ? "Option+Tab" : "Alt+Tab";

  return function SessionSwitcherSettings() {
    const { t: text } = useTranslation(messages);
    const values = useSyncExternalStore(prefs.subscribe, prefs.get, prefs.get);
    const setStyle = useCallback((style: SwitcherStyle) => prefs.update({ style }), []);
    const setOrder = useCallback((order: SwitcherOrder) => prefs.update({ order }), []);
    const setShortcut = useCallback((shortcut: SwitcherShortcut) => prefs.update({ shortcut }), []);
    const setCount = useCallback((value: string) => prefs.update({ maxSessions: Number(value) }), []);
    return (
      <View>
        <SettingsSection title={text("settings.title")}>
          <SettingsCard>
            <SettingsSelect
              label={text("settings.shortcut")}
              value={values.shortcut}
              options={SHORTCUTS.map((value) => ({ value, label: shortcutLabel(value) }))}
              onValueChange={setShortcut}
            />
            <SettingsSelect
              label={text("settings.style")}
              value={values.style}
              options={STYLES.map((value) => ({ value, label: text(`settings.styles.${value}`) }))}
              onValueChange={setStyle}
            />
            <SettingsSelect
              label={text("settings.order")}
              value={values.order}
              options={ORDERS.map((value) => ({ value, label: text(`settings.orders.${value}`) }))}
              onValueChange={setOrder}
            />
            <SettingsSelect
              label={text("settings.maxSessions")}
              value={String(values.maxSessions)}
              options={SESSION_COUNTS}
              onValueChange={setCount}
            />
          </SettingsCard>
        </SettingsSection>
      </View>
    );
  };
}
