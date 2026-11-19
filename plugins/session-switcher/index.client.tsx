import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Platform } from "react-native";
import { watchAgents } from "./client/hosts";
import { label, textNow, type TextKey } from "./client/i18n";
import { makeSettings } from "./client/settings";
import { joinSwitcher } from "./client/switcher";

export default function contribute(client: PluginClientContext) {
  // The switcher reads the keyboard and draws over the app's web DOM: desktop and web only.
  if (Platform.OS !== "web" || typeof window === "undefined") return () => {};

  const text = (key: TextKey) => textNow(client, key);
  const feed = watchAgents(client.paseo, () => {});
  const { switcher, release } = joinSwitcher(window, feed, text);
  const removers = [
    client.addSettingsScreen({
      id: "session-switcher",
      title: label("settings.title"),
      icon: "Layers",
      Component: makeSettings(switcher),
    }),
    client.addCommandCenterItem({
      id: "switch-session",
      title: label("switchSession"),
      icon: "Layers",
      keywords: ["session", "agent", "switch", "recent", "tab"],
      context: "global",
      onSelect() {
        // Let the Command Center close and hand focus back first.
        setTimeout(() => switcher.openSticky(), 0);
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
    release();
    feed.dispose();
  };
}
