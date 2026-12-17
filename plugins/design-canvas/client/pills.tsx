import type { PluginButtonRegistration, PluginClientContext, PluginComposerPillItemProps } from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { useEffect, useSyncExternalStore } from "react";
import { usesCanvas } from "../shared/rpc";
import { label, messages } from "./i18n";
import { PLUGIN_ICON_SVG } from "./icons";
import { PANEL_ID } from "./open";

/** How long a "no canvas here" answer is trusted; an agent may set the workspace up meanwhile. */
const RECHECK_MS = 20_000;

/** What each workspace said about using the canvas, shared by every pill on this client. */
const known = new Map<string, { uses: boolean; at: number; pending?: Promise<boolean> }>();
const listeners = new Set<() => void>();

function remember(workspaceId: string, uses: boolean): void {
  const changed = known.get(workspaceId)?.uses !== uses;
  known.set(workspaceId, { uses, at: Date.now() });
  if (changed) for (const listener of listeners) listener();
}

/** Sets a workspace up for the canvas through `init` and shows its pills at once, without asking again. */
export async function startCanvas<T>(workspaceId: string, init: () => Promise<T>): Promise<T> {
  const result = await init();
  remember(workspaceId, true);
  return result;
}

function usesCanvasIn(client: PluginClientContext, workspaceId: string): Promise<boolean> {
  const entry = known.get(workspaceId);
  if (entry?.pending) return entry.pending;
  if (entry && (entry.uses || Date.now() - entry.at < RECHECK_MS)) return Promise.resolve(entry.uses);
  const pending = client
    .rpc(usesCanvas, { workspaceId })
    .then(({ initialized }) => initialized)
    .catch(() => false)
    .then((initialized) => {
      remember(workspaceId, initialized);
      return initialized;
    });
  known.set(workspaceId, { uses: entry?.uses ?? false, at: entry?.at ?? 0, pending });
  return pending;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * A Design pill in the composer of every agent whose workspace uses the canvas, opening that
 * agent's Design tab. Paseo 0.20+ mounts the pill only for agent tabs on screen, which then ask
 * about their own workspace; older hosts fall back to watching every agent.
 */
export function contributeDesignPills(client: PluginClientContext): () => void {
  if (typeof client.addComposerPillItem !== "function") return watchAgentsForPills(client);

  function DesignPill({ workspaceId, agentId }: PluginComposerPillItemProps) {
    const { t } = useTranslation(messages);
    const uses = useSyncExternalStore(subscribe, () => known.get(workspaceId)?.uses ?? false);
    useEffect(() => {
      void usesCanvasIn(client, workspaceId);
    }, [workspaceId]);
    if (!uses) return null;
    return (
      <ComposerPill
        icon={{ svg: PLUGIN_ICON_SVG }}
        label={t("panelTitle")}
        title={t("openCanvas")}
        onPress={() => client.openPanel(PANEL_ID, { workspaceId, agentId })}
      />
    );
  }

  return client.addComposerPillItem({ id: "design", title: label("panelTitle"), Component: DesignPill });
}

/**
 * Before Paseo 0.20 a composer pill needs its agent up front, so this watches every agent and adds
 * a pill to the ones in workspaces that use the canvas.
 */
// COMPAT(composerPillItems): Paseo 0.20 added addComposerPillItem; remove once 0.20 is the minimum.
function watchAgentsForPills(client: PluginClientContext): () => void {
  const lifetime = new AbortController();
  const pills = new Map<string, PluginButtonRegistration>();

  function drop(agentId: string): void {
    pills.get(agentId)?.remove();
    pills.delete(agentId);
  }

  async function consider(agent: { id: string; workspaceId?: string | null; archivedAt?: string | null; internal?: boolean }) {
    const workspaceId = agent.workspaceId;
    if (!workspaceId || agent.archivedAt || agent.internal) return drop(agent.id);
    if (pills.has(agent.id)) return;
    if (!(await usesCanvasIn(client, workspaceId)) || lifetime.signal.aborted || pills.has(agent.id)) return;
    const agentId = agent.id;
    pills.set(
      agentId,
      client.addComposerPill({
        id: "design",
        workspaceId,
        agentId,
        button: {
          title: label("openCanvas"),
          icon: { svg: PLUGIN_ICON_SVG },
          label: label("panelTitle"),
          behavior: { kind: "action", onPress: () => client.openPanel(PANEL_ID, { workspaceId, agentId }) },
        },
      }),
    );
  }

  void client.paseo.agents
    .list({ subscribe: {}, signal: lifetime.signal })
    .then(({ subscription }) => {
      subscription.subscribe({
        snapshot: ({ entries }) => {
          const ids = new Set(entries.map(({ agent }) => agent.id));
          for (const id of [...pills.keys()]) if (!ids.has(id)) drop(id);
          for (const { agent } of entries) void consider(agent);
        },
        update: (message) => {
          if (message.type !== "agent_update") return;
          const update = message.payload;
          if (update.kind === "upsert") void consider(update.agent);
          else drop(update.agentId);
        },
      });
      return undefined;
    })
    .catch((error) => {
      if (!lifetime.signal.aborted) console.error("[design-canvas] Watching agents for Design pills failed", error);
    });

  return () => {
    lifetime.abort();
    for (const id of [...pills.keys()]) drop(id);
  };
}
