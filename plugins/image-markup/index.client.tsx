import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { textNow } from "./client/i18n";
import { installImageMarkup } from "./client/markup";
import { MarkupSettingsScreen } from "./client/settings";
import { setToolbarPosition } from "./client/settingsState";
import { toolbarPositionRpc } from "./shared/contract";
import type { ToolbarPosition } from "./shared/settings";

export default function contribute(client: PluginClientContext) {
  /** Reads the saved toolbar position from the daemon and remembers it for the next editor. */
  const readToolbarPosition = async (): Promise<ToolbarPosition> => {
    const { position } = await client.rpc(toolbarPositionRpc, {});
    setToolbarPosition(position);
    return position;
  };
  void readToolbarPosition().catch(() => {});

  client.addSettingsScreen({
    id: "settings",
    title: "Image markup",
    icon: "PenLine",
    Component: MarkupSettingsScreen,
  });

  // The editor draws on an HTML canvas over the app's web DOM: web and desktop only.
  if (Platform.OS !== "web" || typeof document === "undefined") return () => {};

  return installImageMarkup(document, (key, values) => textNow(client, key, values), readToolbarPosition);
}
