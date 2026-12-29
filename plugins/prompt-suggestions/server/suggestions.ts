import type { PluginLifecycleEvents } from "@getpaseo/plugin/server";
import type { LastRun } from "../shared/rpc";
import { type SkipReason, skipReason, type SuggestionSettings } from "../shared/settings";
import type { SuggestionRow } from "../shared/suggestion-row";
import { normalizeSuggestion } from "./filter";
import type { BackendRequest } from "./backends";
import { buildTranscript, countUserMessages, type TimelineItem } from "./transcript";

/** The newest part of an agent's conversation, oldest item first. */
export interface RecentTimeline {
  items: readonly TimelineItem[];
  /** Earlier items exist that were not read. */
  hasOlder: boolean;
}

/**
 * A completed turn, with its conversation read on demand. The hook's own `timeline` field is
 * always empty since Paseo 0.13, so history comes from the daemon's timeline instead.
 */
export type TurnEndedEvent = Pick<
  PluginLifecycleEvents["agent.turn_ended"],
  "agent" | "turnId" | "outcome"
> & {
  readTimeline(): Promise<RecentTimeline>;
};

/** Generations running at once across all agents; each one is a CLI process or helper agent. */
export const MAX_CONCURRENT_GENERATIONS = 2;
/** A run takes about three seconds; one started with less budget left would only be killed. */
const MIN_RUN_MS = 5_000;

/** Writes this plugin's row for one agent; the same row id replaces the earlier row in place. */
export type RowWriter = (rowId: string, row: SuggestionRow) => Promise<void>;

/** `timeoutMs` is what is left of the budget after waiting for a slot. */
export type GenerationRequest = BackendRequest;

export type Outcome =
  | { status: "suggested" }
  | {
      status: "none";
      reason:
        | SkipReason
        | "settings-invalid"
        | "manual-only"
        | "subagent"
        | "background-agent"
        | "not-completed"
        | "no-conversation"
        | "duplicate"
        | "drafting"
        | "cancelled"
        | "rate-limited"
        | "busy"
        | "failed"
        | "empty-reply";
    };

export interface SuggestionCoordinatorDeps {
  /** Current settings, or null while they load or when they are invalid: then nothing is suggested. */
  settings(): SuggestionSettings | null;
  generate(request: GenerationRequest): Promise<string | null>;
  createRowId(): string;
  log(message: string): void;
  logError(message: string, error: unknown): void;
}

interface AgentState {
  /** Generation in flight for the turn that just ended. */
  controller: AbortController | null;
  /** Row currently shown as `ready`, which the next turn must dismiss. */
  liveRowId: string | null;
  /** The turn already handled, so a repeated event never pays for a second prediction. */
  turnId: string | null;
  /** Conversation and settings behind the live row: asking again for the same costs nothing. */
  liveKey: string | null;
  /** The user is writing their own message. */
  drafting: boolean;
}

export interface SuggestionCoordinator {
  turnEnded(event: TurnEndedEvent, write: RowWriter, hookSignal: AbortSignal): Promise<Outcome>;
  /** A prediction the user asked for: it ignores the automatic switch and the history minimum. */
  requested(
    event: Pick<TurnEndedEvent, "agent" | "readTimeline">,
    write: RowWriter,
  ): Promise<Outcome>;
  /** The composer gained or lost text; gaining it cancels and dismisses. */
  draft(agentId: string, drafting: boolean, write: RowWriter): Promise<void>;
  lastRun(): LastRun | null;
  /** The suggestion no longer applies: a turn opened, or the agent closed or was archived. */
  invalidate(agentId: string, write: RowWriter): Promise<void>;
  dispose(): void;
}

type Release = () => void;

/** Hands out a fixed number of slots; waiters get them in order and give up on abort or timeout. */
function createSlots(limit: number) {
  let free = limit;
  const waiters: Array<(granted: boolean) => void> = [];

  function grant(): Release {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      // A freed slot goes straight to the next waiter.
      const next = waiters.shift();
      if (next) next(true);
      else free += 1;
    };
  }

  return {
    acquire(signal: AbortSignal, waitMs: number): Promise<Release | null> {
      if (signal.aborted) return Promise.resolve(null);
      if (free > 0) {
        free -= 1;
        return Promise.resolve(grant());
      }
      return new Promise((resolve) => {
        function settle(granted: boolean): void {
          clearTimeout(timer);
          signal.removeEventListener("abort", giveUp);
          const index = waiters.indexOf(settle);
          if (index !== -1) waiters.splice(index, 1);
          resolve(granted ? grant() : null);
        }
        function giveUp(): void {
          settle(false);
        }
        const timer = setTimeout(giveUp, waitMs);
        signal.addEventListener("abort", giveUp, { once: true });
        waiters.push(settle);
      });
    },
  };
}

export function createSuggestionCoordinator(deps: SuggestionCoordinatorDeps): SuggestionCoordinator {
  const agents = new Map<string, AgentState>();
  const slots = createSlots(MAX_CONCURRENT_GENERATIONS);

  function stateOf(agentId: string): AgentState {
    let state = agents.get(agentId);
    if (!state) {
      state = { controller: null, liveRowId: null, turnId: null, liveKey: null, drafting: false };
      agents.set(agentId, state);
    }
    return state;
  }

  async function writeSafely(write: RowWriter, rowId: string, row: SuggestionRow): Promise<void> {
    try {
      await write(rowId, row);
    } catch (error) {
      deps.logError(`Could not write suggestion row ${rowId}`, error);
    }
  }

  async function dismissLive(state: AgentState, write: RowWriter): Promise<void> {
    state.controller?.abort();
    state.controller = null;
    await dismissRow(state, write);
  }

  async function dismissRow(state: AgentState, write: RowWriter): Promise<void> {
    const rowId = state.liveRowId;
    state.liveRowId = null;
    state.liveKey = null;
    if (rowId) await writeSafely(write, rowId, { status: "dismissed" });
  }

  const startedRuns: number[] = [];
  let last: LastRun | null = null;

  function overHourlyLimit(limit: number): boolean {
    const hourAgo = Date.now() - 3_600_000;
    while (startedRuns.length > 0 && startedRuns[0]! <= hourAgo) startedRuns.shift();
    return limit > 0 && startedRuns.length >= limit;
  }

  function blocked(
    settings: SuggestionSettings | null,
    agent: TurnEndedEvent["agent"],
  ): Outcome | null {
    if (!settings) return { status: "none", reason: "settings-invalid" };
    // Also keeps a helper agent's own turn from starting another prediction.
    if (agent.background) return { status: "none", reason: "background-agent" };
    if (agent.parentAgentId !== null && !settings.includeSubagents) {
      return { status: "none", reason: "subagent" };
    }
    const reason = skipReason(settings, agent);
    return reason ? { status: "none", reason } : null;
  }

  async function predict(
    state: AgentState,
    event: Pick<TurnEndedEvent, "agent" | "readTimeline">,
    write: RowWriter,
    hookSignal: AbortSignal,
    onDemand: boolean,
  ): Promise<Outcome> {
    const none = (reason: Extract<Outcome, { status: "none" }>["reason"]): Outcome => ({
      status: "none",
      reason,
    });
    const agentId = event.agent.id;
    const settings = deps.settings();
    const refusal = blocked(settings, event.agent);
    if (refusal || !settings) return refusal ?? none("settings-invalid");

    // Claimed before the first await, so a turn opening meanwhile cancels this prediction.
    state.controller?.abort();
    const controller = new AbortController();
    state.controller = controller;
    const abortWithHook = () => controller.abort();
    hookSignal.addEventListener("abort", abortWithHook, { once: true });
    const startedAt = Date.now();
    const budgetMs = settings.timeoutSeconds * 1000;
    try {
      let timeline: RecentTimeline;
      try {
        timeline = await event.readTimeline();
      } catch (error) {
        deps.logError(`Could not read the conversation of agent ${agentId}`, error);
        return none("failed");
      }
      // Like Claude Code, the first exchange gets no suggestion unless one is asked for.
      const hasHistory = timeline.hasOlder || countUserMessages(timeline.items) >= 2;
      if (!hasHistory && !onDemand) return none("no-conversation");
      const transcript = buildTranscript(timeline.items, settings.maxContextChars);
      if (transcript.length === 0) return none("no-conversation");
      if (hookSignal.aborted || controller.signal.aborted) return none("cancelled");

      const keyOf = (values: SuggestionSettings) => JSON.stringify([transcript, values]);
      if (state.liveRowId && state.liveKey === keyOf(settings)) return { status: "suggested" };

      // Waiting spends the same budget as the run, so the hook still ends in time.
      const release = await slots.acquire(controller.signal, budgetMs - MIN_RUN_MS);
      if (!release || controller.signal.aborted) {
        release?.();
        if (controller.signal.aborted) return none("cancelled");
        deps.log(`No suggestion for agent ${agentId}: no free slot in time`);
        return none("busy");
      }
      let raw: string | null;
      let latest: SuggestionSettings | null;
      let usage = "";
      try {
        // Read again: a save while this waited applies to it, so an excluded provider stays out.
        latest = deps.settings();
        const changed = blocked(latest, event.agent);
        if (changed || !latest) {
          deps.log(`No suggestion for agent ${agentId}: settings changed while it waited`);
          return changed ?? none("settings-invalid");
        }
        if (overHourlyLimit(latest.maxPerHour)) {
          deps.log(`No suggestion for agent ${agentId}: hourly limit reached`);
          return none("rate-limited");
        }
        startedRuns.push(Date.now());
        raw = await deps.generate({
          transcript,
          settings: latest,
          timeoutMs: budgetMs - (Date.now() - startedAt),
          signal: controller.signal,
          onUsage: (count) => {
            usage = `, ${count.inputTokens} tokens in, ${count.outputTokens} out`;
          },
        });
      } catch (error) {
        if (controller.signal.aborted) return none("cancelled");
        deps.logError(`Suggestion generation failed for agent ${agentId}`, error);
        last = { at: Date.now(), summary: error instanceof Error ? error.message : String(error) };
        return none("failed");
      } finally {
        release();
      }
      if (controller.signal.aborted || state.controller !== controller) return none("cancelled");

      const text = normalizeSuggestion(raw);
      const summary = `${latest.generator}/${latest.model}, ${Date.now() - startedAt} ms${usage}`;
      last = { at: Date.now(), summary: text ? summary : `${summary}, no usable reply` };
      // Neither the conversation nor the suggestion goes to the log.
      deps.log(`${text ? "Suggested" : "No usable reply"} for agent ${agentId}: ${summary}`);
      if (!text) return none("empty-reply");

      await dismissRow(state, write);
      if (controller.signal.aborted) return none("cancelled");
      const rowId = deps.createRowId();
      // Claimed before the write, so a turn opening during it still dismisses this row.
      state.liveRowId = rowId;
      state.liveKey = keyOf(latest);
      await writeSafely(write, rowId, { status: "ready", text });
      return { status: "suggested" };
    } finally {
      hookSignal.removeEventListener("abort", abortWithHook);
      if (state.controller === controller) state.controller = null;
    }
  }

  return {
    async turnEnded(event, write, hookSignal) {
      const state = stateOf(event.agent.id);
      if (event.turnId !== null && state.turnId === event.turnId) {
        return { status: "none", reason: "duplicate" };
      }
      state.turnId = event.turnId;
      await dismissLive(state, write);
      if (event.outcome.kind !== "completed") return { status: "none", reason: "not-completed" };
      if (deps.settings()?.automatic === false) return { status: "none", reason: "manual-only" };
      if (state.drafting) return { status: "none", reason: "drafting" };
      return predict(state, event, write, hookSignal, false);
    },

    requested: (event, write) =>
      predict(stateOf(event.agent.id), event, write, new AbortController().signal, true),

    async draft(agentId, drafting, write) {
      const state = stateOf(agentId);
      state.drafting = drafting;
      if (drafting) await dismissLive(state, write);
    },

    lastRun: () => last,

    async invalidate(agentId, write) {
      const state = agents.get(agentId);
      if (!state) return;
      state.drafting = false;
      await dismissLive(state, write);
    },

    dispose() {
      for (const state of agents.values()) state.controller?.abort();
      agents.clear();
    },
  };
}
