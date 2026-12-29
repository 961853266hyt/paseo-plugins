import type {
  PluginHookContext,
  PluginServerContext,
  PluginSettingsState,
} from "@getpaseo/plugin/server";
import { randomUUID } from "node:crypto";
import { setFlagsFromString } from "node:v8";
import { generate } from "./server/backends";
import {
  createSuggestionCoordinator,
  type RecentTimeline,
  type RowWriter,
} from "./server/suggestions";
import { draftRpc, generateRpc, statusRpc } from "./shared/rpc";
import { type SuggestionSettings, suggestionSettings } from "./shared/settings";
import { SUGGESTION_ROW_KIND, SUGGESTION_ROW_VERSION } from "./shared/suggestion-row";

// This process checks every daemon message with one generated validator of about 11 MB
// (`safeParse_WSOutboundMessageSchema` in @getpaseo/protocol). Where Maglev is on, as on Node 24,
// Maglev compiles it again and again on a worker thread, and glibc keeps the native memory: a
// 3-minute load reached 2.2 GB, against 277 MB without Maglev. Turbofan already skips a function
// this large. The bundle runs before the daemon client connects, so this precedes the first
// message.
setFlagsFromString("--no-maglev");

function log(message: string): void {
  console.log(`[prompt-suggestions] ${message}`);
}

function logError(message: string, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(`[prompt-suggestions] ${message}: ${detail}`);
}

type Paseo = PluginHookContext["paseo"];

function rowWriter(agentId: string, paseo: Paseo): RowWriter {
  return async (rowId, row) => {
    await paseo.agents.ref(agentId).timeline.append({
      type: "plugin",
      id: rowId,
      kind: SUGGESTION_ROW_KIND,
      version: SUGGESTION_ROW_VERSION,
      data: row,
    });
  };
}

/** Timeline entries read after a turn: enough for the transcript's character budget. */
const RECENT_ENTRIES = 60;

async function readRecentTimeline(
  agentId: string,
  paseo: Paseo,
): Promise<RecentTimeline> {
  const page = await paseo.agents
    .ref(agentId)
    .timeline.refetch({ direction: "tail", limit: RECENT_ENTRIES });
  return { items: page.entries.map((entry) => entry.item), hasOlder: page.hasOlder };
}

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(suggestionSettings);
  // Null until the first read and while the stored settings are invalid.
  let current: SuggestionSettings | null = null;
  let changed = false;
  function apply(state: PluginSettingsState<typeof suggestionSettings.schema>): void {
    if (state.status === "ready") {
      current = state.values;
    } else {
      current = null;
      logError("Settings are invalid, so no suggestions are made", state.error);
    }
  }
  // Saves apply live, without a plugin reload; a save that lands first wins over the initial read.
  const stopSettings = settings.subscribe((state) => {
    changed = true;
    apply(state);
  });
  void settings.read().then(
    (state) => {
      if (!changed) apply(state);
    },
    (error) => logError("Could not read settings", error),
  );

  // Hooks and RPCs each get a client; a generation needs one to read the Paseo config.
  let paseoClient: Paseo | null = null;
  const coordinator = createSuggestionCoordinator({
    settings: () => current,
    generate: (request) => generate(paseoClient!, request),
    // Row ids must stay unique across plugin reloads: daemon memory keeps earlier rows.
    createRowId: () => `suggestion-${randomUUID()}`,
    log,
    logError,
  });
  const use = (paseo: Paseo): Paseo => (paseoClient = paseo);

  const invalidate = (agentId: string, paseo: Paseo) =>
    coordinator.invalidate(agentId, rowWriter(agentId, use(paseo)));

  server.handle(generateRpc, async ({ agentId }, { paseo }) => {
    const found = await paseo.agents.ref(agentId).refresh();
    const agent = found?.agent;
    if (!agent) return { status: "none" as const, reason: "no-conversation" };
    if (agent.status !== "idle") return { status: "none" as const, reason: "busy" };
    return coordinator.requested(
      {
        agent: {
          id: agent.id,
          workspaceId: agent.workspaceId ?? null,
          parentAgentId: agent.labels?.["paseo.parent-agent-id"] ?? null,
          provider: agent.provider,
          cwd: agent.cwd,
          title: agent.title,
          background: agent.background ?? false,
          metadata: agent.metadata ?? {},
        },
        readTimeline: () => readRecentTimeline(agentId, paseo),
      },
      rowWriter(agentId, use(paseo)),
    );
  });
  server.handle(draftRpc, async ({ agentId, drafting }, { paseo }) => {
    await coordinator.draft(agentId, drafting, rowWriter(agentId, use(paseo)));
    return {};
  });
  server.handle(statusRpc, async () => ({ lastRun: coordinator.lastRun() }));

  const removers = [
    server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, context) => {
      await coordinator.turnEnded(
        { agent, turnId, outcome, readTimeline: () => readRecentTimeline(agent.id, context.paseo) },
        rowWriter(agent.id, use(context.paseo)),
        context.signal,
      );
    }),
    server.addHook("agent.turn.before", async ({ agent }, context) =>
      invalidate(agent.id, context.paseo),
    ),
    server.addHook("agent.close.after", async ({ agent }, context) =>
      invalidate(agent.id, context.paseo),
    ),
    server.addHook("agent.archive.after", async ({ agent }, context) =>
      invalidate(agent.id, context.paseo),
    ),
  ];

  return () => {
    for (const remove of removers) remove();
    stopSettings();
    coordinator.dispose();
  };
}
