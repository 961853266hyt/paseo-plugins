import {
  type PluginChatFooterItemProps,
  useAgent,
  useComposers,
  useRpc,
} from "@getpaseo/plugin/client";
import { type ComponentType, useCallback, useEffect, useSyncExternalStore } from "react";
import { Text } from "react-native";
import { draftRpc } from "../shared/rpc";
import { type TextKey, useText } from "./i18n";
import type { SuggestionStore } from "./suggestion-store";

const NOTICE_MS = 6000;

/**
 * Sits at the bottom of each visible chat on every platform. It tells the daemon when the composer
 * holds text, so nothing is predicted over a message being written, and shows why a requested
 * suggestion did not come.
 */
export function createComposerWatch(
  store: SuggestionStore,
): ComponentType<PluginChatFooterItemProps> {
  return function ComposerWatch({ agentId, theme }: PluginChatFooterItemProps) {
    const t = useText();
    const sendDraft = useRpc(draftRpc);
    const composers = useComposers({ agentId });
    const drafting = (composers[0]?.prompt ?? "").trim().length > 0;
    // A turn ending resends the state: the daemon forgets drafts when a turn opens.
    const status = useAgent(agentId, (agent) => agent.status);

    useEffect(() => {
      if (status !== "idle") return;
      if (drafting) store.remove(agentId);
      void sendDraft({ agentId, drafting }).catch(() => undefined);
    }, [agentId, drafting, status, sendDraft]);

    const subscribe = useCallback((listener: () => void) => store.subscribe(listener), []);
    const reason = useSyncExternalStore(subscribe, () => store.notice(agentId));
    useEffect(() => {
      if (!reason) return;
      const timer = setTimeout(() => store.setNotice(agentId, null), NOTICE_MS);
      return () => clearTimeout(timer);
    }, [agentId, reason]);

    if (!reason) return null;
    return (
      <Text
        accessibilityRole="alert"
        style={{ paddingVertical: 8, color: theme.colors.foregroundMuted }}
      >
        {t(`notice.${reason}` as TextKey)}
      </Text>
    );
  };
}
