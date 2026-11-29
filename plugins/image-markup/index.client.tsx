import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { textNow } from "./client/i18n";
import { installImageMarkup } from "./client/markup";
import { MarkupSettingsScreen } from "./client/settings";
import { setAlwaysShowAnnotate, setToolbarPosition } from "./client/settingsState";
import { preferencesRpc } from "./shared/contract";

export default function contribute(client: PluginClientContext) {
  /** Reads the saved preferences from the daemon and remembers them for the next editor. */
  const readPreferences = async () => {
    const { position, alwaysShow } = await client.rpc(preferencesRpc, {});
    setToolbarPosition(position);
    setAlwaysShowAnnotate(alwaysShow);
    return { position, alwaysShow };
  };
  void readPreferences().catch(() => {});

  client.addSettingsScreen({
    id: "settings",
    title: "Image markup",
    icon: "PenLine",
    Component: MarkupSettingsScreen,
  });

  // The editor draws on an HTML canvas over the app's web DOM: web and desktop only.
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};

  return installImageMarkup(
    document,
    (key, values) => textNow(client, key, values),
    readPreferences,
  );
}
