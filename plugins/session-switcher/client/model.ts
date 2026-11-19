/** An agent session on a host. */
export interface SessionRef {
  serverId: string;
  agentId: string;
}

export interface ViewedSession extends SessionRef {
  /** When it was last on screen, in epoch ms. */
  viewedAt: number;
}

/** A session the switcher lists, with the time its row shows. */
export interface SwitcherEntry extends SessionRef {
  /**
   * When the session was last viewed or last active, whichever the switcher is ordered by, in
   * epoch ms. Null when ordered by last viewed and it has not been viewed on this client.
   */
  at: number | null;
}

export type SwitcherState =
  | { status: "closed" }
  | { status: "open"; sessions: readonly SwitcherEntry[]; index: number };

export const CLOSED: SwitcherState = { status: "closed" };

export type SwitcherOrder = "lastViewed" | "lastActivity";
export const ORDERS: readonly SwitcherOrder[] = ["lastViewed", "lastActivity"];

/** How the switcher draws its list: a plain list, or one of the centered wheels. */
export type SwitcherStyle = "list" | "wheel" | "focus" | "depth";
export const STYLES: readonly SwitcherStyle[] = ["list", "wheel", "focus", "depth"];

export const MIN_SESSIONS = 2;
export const MAX_SESSIONS = 15;

export function sameSession(left: SessionRef, right: SessionRef): boolean {
  return left.serverId === right.serverId && left.agentId === right.agentId;
}

export function sessionKey({ serverId, agentId }: SessionRef): string {
  return `${serverId}:${agentId}`;
}

/** Opens the switcher on the session before the current one, or moves its selection. */
export function stepSwitcher(
  state: SwitcherState,
  input: { delta: 1 | -1; sessions: readonly SwitcherEntry[]; current: SessionRef | null },
): SwitcherState {
  if (state.status === "open") {
    const count = state.sessions.length;
    return { ...state, index: (state.index + input.delta + count) % count };
  }
  const { delta, sessions, current } = input;
  const first = sessions[0];
  const startsAtCurrent = current !== null && first !== undefined && sameSession(first, current);
  const switchable = startsAtCurrent ? sessions.length - 1 : sessions.length;
  if (switchable <= 0) return CLOSED;
  const firstIndex = startsAtCurrent ? 1 : 0;
  return { status: "open", sessions, index: delta > 0 ? firstIndex : sessions.length - 1 };
}

export function selectIndex(state: SwitcherState, index: number): SwitcherState {
  if (state.status !== "open" || index === state.index || !state.sessions[index]) return state;
  return { ...state, index };
}

export function selectedSession(state: SwitcherState): SwitcherEntry | null {
  return state.status === "open" ? (state.sessions[state.index] ?? null) : null;
}

export interface OpenableSession extends SessionRef {
  lastActivityAt: number;
}

/** The sessions the switcher lists, first to last, cut to the limit. */
export function listSessions(input: {
  order: SwitcherOrder;
  recentlyViewed: readonly ViewedSession[];
  sessions: readonly OpenableSession[];
  /** The session on screen, which is being viewed `now`. */
  current: SessionRef | null;
  now: number;
  limit: number;
}): SwitcherEntry[] {
  const byActivity = [...input.sessions].sort(
    (left, right) => right.lastActivityAt - left.lastActivityAt,
  );
  if (input.order === "lastActivity") {
    return byActivity
      .slice(0, input.limit)
      .map(({ serverId, agentId, lastActivityAt }) => ({ serverId, agentId, at: lastActivityAt }));
  }
  const { current, now } = input;
  const viewed = input.recentlyViewed
    .filter((recent) => byActivity.some((candidate) => sameSession(candidate, recent)))
    .map(({ serverId, agentId, viewedAt }) => ({
      serverId,
      agentId,
      at: current && sameSession(current, { serverId, agentId }) ? now : viewedAt,
    }));
  // Like Cmd+Tab, which lists every running app: sessions not viewed here follow the viewed ones,
  // so the switcher works on a client that has not opened any yet.
  const unviewed = byActivity
    .filter((candidate) => !viewed.some((recent) => sameSession(recent, candidate)))
    .map(({ serverId, agentId }) => ({ serverId, agentId, at: null }));
  return [...viewed, ...unviewed].slice(0, input.limit);
}

// ---- wheel layout ---------------------------------------------------------------------------

export type WheelStyle = Exclude<SwitcherStyle, "list">;

/** Rows up to this far from the selection show; further ones have faded out. */
export const WHEEL_VISIBLE_DISTANCE = 3;

/**
 * How far row `position` sits from the selected row, going around the loop. Ends meet, so the
 * last session sits just above the first. With an even count the row opposite the selection goes
 * below it, where the next press lands, so each session shows once.
 */
export function wheelOffset(position: number, selected: number, count: number): number {
  const ahead = (((position - selected) % count) + count) % count;
  return ahead > count / 2 ? ahead - count : ahead;
}

export interface WheelRowLayout {
  translateY: number;
  /** Tilt in degrees; only the wheel tilts its rows. */
  rotateX: number;
  scale: number;
  blur: number;
  opacity: number;
  brightness: number;
  zIndex: number;
}

interface WheelSteps {
  translateY: readonly number[];
  scale: readonly number[];
  blur: readonly number[];
  opacity: readonly number[];
  brightness: readonly number[];
}

/** The wheel: rows on a drum seen edge on, so each step tilts further away. */
const WHEEL_ROW_ANGLE = 21;
const WHEEL_RADIUS = 156;

// The stacks' cards float over the app, so they stay opaque and recede by dimming into the
// backdrop instead: a see-through card shows the app behind it, sharp, through its text.
const STEPS: Record<Exclude<WheelStyle, "wheel">, WheelSteps> = {
  // A flat stack: neighbours step down in size, focus and light.
  focus: {
    translateY: [0, 84, 150, 204],
    scale: [1, 0.86, 0.74, 0.64],
    blur: [0, 1.6, 3.6, 6],
    opacity: [1, 1, 1, 1],
    brightness: [1, 0.86, 0.72, 0.6],
  },
  // Cards tucked behind the selection, above and below it.
  depth: {
    translateY: [0, 52, 94, 126],
    scale: [1, 0.9, 0.8, 0.72],
    blur: [0, 2, 4.5, 7],
    opacity: [1, 1, 1, 1],
    brightness: [1, 0.88, 0.76, 0.66],
  },
};

const WHEEL_BLUR = [0, 1.2, 2.8, 4.5];
const WHEEL_OPACITY = [1, 0.72, 0.42, 0.16];

/** Where a row `offset` rows from the selection sits, and how much it recedes. */
export function wheelRowLayout(style: WheelStyle, offset: number): WheelRowLayout {
  const distance = Math.abs(offset);
  const step = Math.min(distance, WHEEL_VISIBLE_DISTANCE);
  const direction = Math.sign(offset);
  const hidden = distance > WHEEL_VISIBLE_DISTANCE;
  const zIndex = Math.max(0, 10 - distance);
  if (style === "wheel") {
    const angle = direction * step * WHEEL_ROW_ANGLE;
    return {
      translateY: Math.round(WHEEL_RADIUS * Math.sin((angle * Math.PI) / 180)),
      rotateX: angle === 0 ? 0 : -angle,
      scale: offset === 0 ? 1.06 : 1,
      blur: WHEEL_BLUR[step] ?? 0,
      opacity: hidden ? 0 : (WHEEL_OPACITY[step] ?? 0),
      brightness: 1,
      zIndex,
    };
  }
  const steps = STEPS[style];
  return {
    translateY: direction * (steps.translateY[step] ?? 0),
    rotateX: 0,
    scale: steps.scale[step] ?? 1,
    blur: steps.blur[step] ?? 0,
    opacity: hidden ? 0 : (steps.opacity[step] ?? 1),
    brightness: steps.brightness[step] ?? 1,
    zIndex,
  };
}

/**
 * Whether a row went around the back of the wheel rather than stepping along it. It jumps
 * straight to its new place; animating it would sweep it across the selection.
 */
export function wrappedAround(previousOffset: number, offset: number, count: number): boolean {
  return Math.abs(offset - previousOffset) > count / 2;
}

// ---- status -----------------------------------------------------------------------------------

/** The state the sidebar shows an agent in, as Paseo's sidebar derives it. */
export type StatusBucket = "needs_input" | "failed" | "running" | "attention" | "done";

export function statusBucket(agent: {
  status: string;
  activeTurn?: unknown;
  pendingPermissions?: readonly unknown[];
  requiresAttention?: boolean;
  attentionReason?: string | null;
}): StatusBucket {
  if ((agent.pendingPermissions?.length ?? 0) > 0 || agent.attentionReason === "permission") {
    return "needs_input";
  }
  if (agent.status === "error" || agent.attentionReason === "error") return "failed";
  // The sidebar shows an agent running while a turn is open, idle once it closes.
  if (agent.activeTurn || agent.status === "running") return "running";
  if (agent.requiresAttention) return "attention";
  return "done";
}

/** A compact "time ago", as the sidebar shows it: now, 5m, 3h, 2d, then a date (Jan 15). */
export function compactAgo(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const date = new Date(at);
  return `${date.toLocaleDateString("en-US", { month: "short" })} ${date.getDate()}`;
}
