import type { PluginServerContext } from "@getpaseo/plugin/server";
import { toolbarPositionRpc } from "./shared/contract";
import { preferences } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(preferences);
  server.handle(toolbarPositionRpc, async () => {
    const state = await settings.read();
    return {
      position: state.status === "ready" ? state.values.toolbarPosition : "top",
    };
  });
  return () => {};
}
