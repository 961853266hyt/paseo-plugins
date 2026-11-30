import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { textNow } from "./client/i18n";
import { installImageMarkup } from "./client/markup";
import { MarkupSettingsScreen } from "./client/settings";
import { setDirectAnnotate } from "./client/settingsState";
import { preferencesRpc } from "./shared/contract";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({ id: "settings", title: "Image markup", icon: "PenLine", Component: MarkupSettingsScreen });

  // The editor draws on an HTML canvas over the app's web DOM: web and desktop only.
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};

  // The page code reads the saved setting itself; the settings screen keeps it current after that.
  void client
    .rpc(preferencesRpc, {})
    .then(({ directAnnotate }) => setDirectAnnotate(directAnnotate))
    .catch(() => {});

  return installImageMarkup(document, (key, values) => textNow(client, key, values));
}
