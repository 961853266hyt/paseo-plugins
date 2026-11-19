import type { PaseoApi } from "@getpaseo/client";
import { statusBucket, type StatusBucket } from "./model";

/** What a switcher row shows of an agent. */
export interface AgentInfo {
  agentId: string;
  title: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
  projectName: string | null;
  cwd: string;
  status: StatusBucket;
  lastActivityAt: number;
}

type Snapshot = {
  id: string;
  cwd: string;
  workspaceId?: string;
  title: string | null;
  status: string;
  activeTurn?: unknown;
  pendingPermissions?: readonly unknown[];
  requiresAttention?: boolean;
  attentionReason?: string | null;
  attentionTimestamp?: string | null;
  updatedAt: string;
  lastUserMessageAt: string | null;
  archivedAt?: string | null;
  internal?: boolean;
  background?: boolean;
};
type Placement = { projectName?: string; workspaceName?: string | null } | null | undefined;
type Entry = { agent: Snapshot; project?: Placement };
type Update =
  | { kind: "upsert"; agent: Snapshot; project?: Placement }
  | { kind: "remove"; agentId: string };

function time(value: string | null | undefined): number {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toAgentInfo({ agent, project }: Entry): AgentInfo | null {
  // Archived, helper and background agents are not sessions the user switches to.
  if (agent.archivedAt || agent.internal || agent.background) return null;
  return {
    agentId: agent.id,
    title: agent.title?.trim() || null,
    workspaceId: agent.workspaceId ?? null,
    workspaceName: project?.workspaceName?.trim() || null,
    projectName: project?.projectName?.trim() || null,
    cwd: agent.cwd,
    status: statusBucket(agent),
    lastActivityAt: Math.max(time(agent.updatedAt), time(agent.lastUserMessageAt)),
  };
}

/** Applies a pushed update, keeping what the update leaves out of the previous placement. */
export function applyUpdate(agents: Map<string, AgentInfo>, update: Update): Map<string, AgentInfo> {
  const next = new Map(agents);
  if (update.kind === "remove") {
    next.delete(update.agentId);
    return next;
  }
  const info = toAgentInfo(update);
  if (!info) {
    next.delete(update.agent.id);
    return next;
  }
  const previous = agents.get(info.agentId);
  next.set(info.agentId, {
    ...info,
    workspaceName: info.workspaceName ?? (update.project === undefined ? (previous?.workspaceName ?? null) : null),
    projectName: info.projectName ?? (update.project === undefined ? (previous?.projectName ?? null) : null),
  });
  return next;
}

const LIST = {
  page: { limit: 200 },
  sort: [{ key: "updated_at" as const, direction: "desc" as const }],
};

/**
 * One host's agents, kept live: Paseo runs a plugin's client once per host, and each run feeds the
 * one switcher its host's agents.
 */
export function watchAgents(paseo: PaseoApi, onChange: () => void) {
  let agents = new Map<string, AgentInfo>();
  let disposed = false;
  let release: (() => void) | null = null;

  const set = (next: Map<string, AgentInfo>) => {
    agents = next;
    onChange();
  };
  const fromEntries = (entries: readonly unknown[]) =>
    new Map(
      (entries as Entry[]).flatMap((entry) => {
        const info = toAgentInfo(entry);
        return info ? [[info.agentId, info] as const] : [];
      }),
    );

  async function refresh() {
    try {
      const result = await paseo.agents.list(LIST);
      if (!disposed) set(fromEntries(result.entries));
    } catch {
      // Keep the last list; the next open tries again.
    }
  }

  paseo.agents
    .list({ ...LIST, subscribe: {} })
    .then(({ entries, subscription }) => {
      if (disposed) {
        void subscription.release().catch(() => {});
        return;
      }
      set(fromEntries(entries));
      const stop = subscription.subscribe({
        // Also after a reconnect: the whole list again.
        snapshot: (snapshot) => set(fromEntries(snapshot.entries)),
        update: (message) => {
          if (message.type === "agent_update") set(applyUpdate(agents, message.payload as Update));
        },
        error: () => void refresh(),
      });
      release = () => {
        stop();
        void subscription.release().catch(() => {});
      };
    })
    .catch(() => void refresh());

  return {
    get: (): ReadonlyMap<string, AgentInfo> => agents,
    refresh,
    dispose() {
      disposed = true;
      release?.();
    },
  };
}

export type AgentFeed = ReturnType<typeof watchAgents>;
