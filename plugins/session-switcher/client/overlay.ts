import {
  WHEEL_VISIBLE_DISTANCE,
  wheelOffset,
  wheelRowLayout,
  wrappedAround,
  type StatusBucket,
  type SwitcherStyle,
} from "./model";
import type { ProjectIcon, Theme } from "./page";

/** What one switcher row shows. */
export interface Row {
  key: string;
  title: string;
  subtitle: string;
  status: StatusBucket | null;
  statusLabel: string | null;
  /** When it was last viewed or active, already formatted; null shows no time. */
  ago: string | null;
  icon: ProjectIcon | null;
  /** The lettered square's letter when the sidebar shows no icon for the project. */
  letter: string;
}

export interface OverlayActions {
  /** A row was clicked: switch to it. */
  choose(index: number): void;
  /** The pointer moved over a list row: select it, as Cmd+Tab does. */
  highlight(index: number): void;
  /** The wheel was scrolled a notch. */
  step(delta: 1 | -1): void;
  /** The backdrop was clicked. */
  cancel(): void;
}

// The sidebar's status dot colors (Paseo's statusDot* band), light and dark.
const DOTS: Record<"light" | "dark", Partial<Record<StatusBucket, string>>> = {
  light: { needs_input: "#b37824", failed: "#f12e2f", running: "#268ae0", attention: "#299f51" },
  dark: { needs_input: "#db932e", failed: "#f7796d", running: "#5caaf6", attention: "#35c264" },
};

/** Trackpad and mouse-wheel travel that turns the wheel one row, and the fastest it turns. */
const SCROLL_STEP_DELTA = 45;
const SCROLL_STEP_INTERVAL_MS = 70;

export function createOverlay(win: Window & typeof globalThis, actions: OverlayActions) {
  const doc = win.document;
  let root: HTMLElement | null = null;
  let style: HTMLStyleElement | null = null;
  let current: { rows: readonly Row[]; style: SwitcherStyle; index: number } | null = null;
  let rowNodes: HTMLElement[] = [];
  let offsets: number[] = [];
  let pendingScroll = 0;
  let lastStepAt = 0;

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
    const node = doc.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function onWheel(event: WheelEvent) {
    if (!current || current.style === "list") return;
    event.preventDefault();
    pendingScroll += event.deltaY;
    const now = win.performance.now();
    if (Math.abs(pendingScroll) < SCROLL_STEP_DELTA || now - lastStepAt < SCROLL_STEP_INTERVAL_MS) return;
    actions.step(pendingScroll > 0 ? 1 : -1);
    pendingScroll = 0;
    lastStepAt = now;
  }

  function iconNode(row: Row, large: boolean, dots: Partial<Record<StatusBucket, string>>) {
    const box = el("div", "ssw-icon");
    const icon = row.icon;
    if (icon?.src) {
      const img = el("img", "ssw-icon-img");
      img.src = icon.src;
      img.alt = "";
      box.appendChild(img);
    } else {
      const square = el("div", "ssw-icon-square", icon?.letter || row.letter);
      if (icon?.background) square.style.background = icon.background;
      if (icon?.color) square.style.color = icon.color;
      box.appendChild(square);
    }
    box.setAttribute("aria-hidden", "true");
    const dot = row.status ? dots[row.status] : undefined;
    // A finished session shows no badge, as on the sidebar.
    if (dot) {
      const badge = el("div", "ssw-badge");
      badge.style.background = dot;
      box.appendChild(badge);
    }
    if (large) box.classList.add("ssw-large");
    return box;
  }

  function rowContent(node: HTMLElement, row: Row, large: boolean, dots: Partial<Record<StatusBucket, string>>) {
    node.appendChild(iconNode(row, large, dots));
    const text = el("div", "ssw-text");
    text.appendChild(el("div", "ssw-title", row.title));
    const line = el("div", "ssw-subline");
    if (row.subtitle) line.appendChild(el("span", "ssw-subtitle", row.subtitle));
    // Its own span, so a long workspace name truncates before the status does.
    if (row.statusLabel) line.appendChild(el("span", "ssw-status", row.subtitle ? ` · ${row.statusLabel}` : row.statusLabel));
    text.appendChild(line);
    node.appendChild(text);
    if (row.ago) node.appendChild(el("div", "ssw-ago", row.ago));
  }

  function show(rows: readonly Row[], index: number, switcherStyle: SwitcherStyle, theme: Theme) {
    hide();
    current = { rows, style: switcherStyle, index };
    style = el("style", "");
    style.setAttribute("data-session-switcher", "");
    style.textContent = CSS;
    doc.head.appendChild(style);

    root = el("div", `ssw-root ssw-${switcherStyle}`);
    root.setAttribute("data-testid", "session-switcher");
    root.style.setProperty("--ssw-surface", theme.surface);
    root.style.setProperty("--ssw-fg", theme.foreground);
    root.style.setProperty("--ssw-font", theme.font);
    if (theme.dark) root.classList.add("ssw-dark");
    const dots = DOTS[theme.dark ? "dark" : "light"];

    const backdrop = el("div", "ssw-backdrop");
    backdrop.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      actions.cancel();
    });
    root.appendChild(backdrop);

    const stage = el("div", switcherStyle === "list" ? "ssw-panel" : "ssw-stage");
    stage.setAttribute("role", "listbox");
    root.appendChild(stage);
    if (switcherStyle === "wheel") stage.appendChild(el("div", "ssw-lens"));

    rowNodes = rows.map((row, i) => {
      const large = switcherStyle === "focus" || switcherStyle === "depth";
      const frame = el("div", switcherStyle === "list" ? "ssw-row" : "ssw-frame");
      const body = switcherStyle === "list" ? frame : el("div", large ? "ssw-card" : "ssw-wheel-row");
      if (body !== frame) frame.appendChild(body);
      frame.setAttribute("role", "option");
      frame.setAttribute("data-testid", `session-switcher-row-${row.key}`);
      rowContent(body, row, large, dots);
      // A click made while the shortcut's modifier is still held only reliably reaches
      // pointerdown: macOS turns Ctrl-click into a right click.
      frame.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        actions.choose(i);
      });
      // Like Cmd+Tab, moving the pointer over a row selects it; movement, not entry, so a list
      // that opens under a resting pointer keeps the keyboard's choice. The wheel turns to bring
      // the selection to the middle, so it selects on click only.
      if (switcherStyle === "list") frame.addEventListener("pointermove", () => actions.highlight(i));
      stage.appendChild(frame);
      return frame;
    });
    offsets = rows.map((_, i) => wheelOffset(i, index, rows.length));
    doc.body.appendChild(root);
    layout(false);
    win.addEventListener("wheel", onWheel, { passive: false, capture: true });
  }

  function layout(animate: boolean) {
    if (!current) return;
    const { rows, index, style: switcherStyle } = current;
    const reduced = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    rowNodes.forEach((node, i) => {
      const selected = i === index;
      node.classList.toggle("is-selected", selected);
      node.setAttribute("aria-selected", String(selected));
      if (switcherStyle === "list") {
        if (selected) node.scrollIntoView?.({ block: "nearest" });
        return;
      }
      const offset = wheelOffset(i, index, rows.length);
      // A row that went around the back jumps; sweeping it across the selection would read as
      // the wheel spinning the wrong way.
      const jumped = wrappedAround(offsets[i] ?? offset, offset, rows.length);
      offsets[i] = offset;
      const place = wheelRowLayout(switcherStyle, offset);
      node.style.transition = animate && !reduced && !jumped ? "" : "none";
      node.style.transform =
        switcherStyle === "wheel"
          ? `perspective(900px) translateY(${place.translateY}px) rotateX(${place.rotateX}deg) scale(${place.scale})`
          : `translateY(${place.translateY}px) scale(${place.scale})`;
      node.style.opacity = String(place.opacity);
      node.style.filter = `blur(${place.blur}px) brightness(${place.brightness})`;
      node.style.zIndex = String(place.zIndex);
      const hidden = Math.abs(offset) > WHEEL_VISIBLE_DISTANCE;
      node.style.pointerEvents = hidden ? "none" : "auto";
      node.setAttribute("aria-hidden", String(hidden));
    });
  }

  function select(index: number) {
    if (!current || current.index === index) return;
    current = { ...current, index };
    layout(true);
  }

  function hide() {
    win.removeEventListener("wheel", onWheel, { capture: true });
    root?.remove();
    style?.remove();
    root = null;
    style = null;
    current = null;
    rowNodes = [];
    offsets = [];
    pendingScroll = 0;
  }

  return { show, select, hide, isShown: () => root !== null };
}

export type Overlay = ReturnType<typeof createOverlay>;

const CSS = `
.ssw-root { position:fixed; inset:0; z-index:2147483000; font-family:var(--ssw-font); color:var(--ssw-fg);
  --ssw-muted:color-mix(in srgb, var(--ssw-fg) 62%, var(--ssw-surface));
  --ssw-faint:color-mix(in srgb, var(--ssw-fg) 45%, var(--ssw-surface));
  --ssw-surface2:color-mix(in srgb, var(--ssw-fg) 8%, var(--ssw-surface));
  --ssw-border:color-mix(in srgb, var(--ssw-fg) 13%, var(--ssw-surface));
  --ssw-shadow:0 12px 32px rgba(0,0,0,.18), 0 2px 6px rgba(0,0,0,.08);
  display:flex; justify-content:center; align-items:center; user-select:none; -webkit-user-select:none; }
.ssw-root.ssw-dark { --ssw-shadow:0 12px 32px rgba(0,0,0,.5), 0 2px 6px rgba(0,0,0,.3); }
.ssw-backdrop { position:absolute; inset:0; background:rgba(0,0,0,.3); }
.ssw-root:not(.ssw-list) .ssw-backdrop { background:rgba(0,0,0,.55); }
.ssw-panel { position:relative; width:440px; max-width:92%; max-height:80%; overflow-y:auto; padding:8px 0; box-sizing:border-box;
  border:1px solid var(--ssw-border); border-radius:12px; background:var(--ssw-surface); box-shadow:var(--ssw-shadow); }
.ssw-row { display:flex; align-items:center; gap:12px; padding:8px 16px; cursor:pointer; --ssw-on:var(--ssw-surface); }
.ssw-row.is-selected { background:var(--ssw-surface2); --ssw-on:var(--ssw-surface2); }
.ssw-icon { position:relative; width:28px; height:28px; flex-shrink:0; }
.ssw-icon.ssw-large { width:36px; height:36px; }
.ssw-icon-img, .ssw-icon-square { width:100%; height:100%; border-radius:7px; object-fit:cover; display:flex; align-items:center; justify-content:center;
  background:var(--ssw-surface2); color:var(--ssw-fg); font-size:13px; font-weight:500; box-sizing:border-box; }
.ssw-large .ssw-icon-img, .ssw-large .ssw-icon-square { border-radius:9px; font-size:14px; }
.ssw-badge { position:absolute; right:-3px; bottom:-3px; width:8px; height:8px; border-radius:999px; border:2px solid var(--ssw-on, var(--ssw-surface)); }
.ssw-text { flex:1; min-width:0; }
.ssw-title { font-size:14px; line-height:20px; color:var(--ssw-fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ssw-subline { display:flex; min-width:0; font-size:12px; line-height:17px; color:var(--ssw-muted); }
.ssw-subtitle { flex-shrink:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ssw-status { flex-shrink:0; white-space:pre; }
.ssw-ago { flex-shrink:0; font-size:12px; color:var(--ssw-faint); }
.ssw-stage { position:relative; max-width:92%; outline:none; }
.ssw-wheel .ssw-stage { width:560px; height:300px; overflow:hidden; border:1px solid var(--ssw-border); border-radius:16px; background:var(--ssw-surface); box-shadow:var(--ssw-shadow); }
.ssw-focus .ssw-stage { width:600px; height:500px; }
.ssw-depth .ssw-stage { width:600px; height:360px; }
.ssw-lens { position:absolute; left:8px; right:8px; top:118px; height:64px; border-radius:12px; background:var(--ssw-surface2); }
.ssw-frame { position:absolute; cursor:pointer; transition:transform 320ms cubic-bezier(.2,.8,.2,1), filter 320ms cubic-bezier(.2,.8,.2,1), opacity 320ms cubic-bezier(.2,.8,.2,1); }
.ssw-wheel .ssw-frame { left:12px; right:12px; top:122px; height:56px; }
.ssw-focus .ssw-frame { left:0; right:0; top:212px; height:76px; }
.ssw-depth .ssw-frame { left:0; right:0; top:140px; height:80px; }
.ssw-wheel-row { height:100%; display:flex; align-items:center; gap:12px; padding:0 16px; --ssw-on:var(--ssw-surface); }
.ssw-wheel .ssw-frame.is-selected .ssw-wheel-row { --ssw-on:var(--ssw-surface2); }
.ssw-card { height:100%; display:flex; align-items:center; gap:16px; padding:0 24px; box-sizing:border-box;
  border:1px solid var(--ssw-border); border-radius:16px; background:var(--ssw-surface); box-shadow:var(--ssw-shadow); --ssw-on:var(--ssw-surface); }
.ssw-card .ssw-title { font-size:16px; line-height:22px; }
.ssw-card .ssw-subline, .ssw-card .ssw-ago { font-size:14px; line-height:20px; }
`;
