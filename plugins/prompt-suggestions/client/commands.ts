import type { PluginClientContext, PluginCommandCapabilities } from "@getpaseo/plugin/client";
import { generateRpc } from "../shared/rpc";
import { label } from "./i18n";
import type { SuggestionStore } from "./suggestion-store";

/** On-demand prediction from `/suggest` and the Command Center. Neither sends a message. */
export function registerCommands(client: PluginClientContext, store: SuggestionStore): () => void {
  async function suggest(rpc: PluginCommandCapabilities["rpc"], agentId: string): Promise<void> {
    store.setNotice(agentId, null);
    try {
      const outcome = await rpc(generateRpc, { agentId });
      if (outcome.status === "none" && outcome.reason && outcome.reason !== "cancelled") {
        store.setNotice(agentId, outcome.reason);
      }
    } catch {
      store.setNotice(agentId, "failed");
    }
  }

  const removeSlash = client.addSlashCommand({
    name: "suggest",
    description: label("command.description"),
    argumentHint: "",
    context: "agent",
    onSubmit: ({ rpc, agent }) => suggest(rpc, agent.id),
  });
  const removeItem = client.addCommandCenterItem({
    id: "suggest",
    title: label("command.suggest"),
    icon: "Sparkles",
    context: "agent",
    onSelect: ({ rpc, agent }) => suggest(rpc, agent.id),
  });
  return () => {
    removeSlash();
    removeItem();
  };
}
