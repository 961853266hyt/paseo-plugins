import {
  clampPoint,
  clampRect,
  fitScale,
  fontSize,
  History,
  isMeaningfulDrag,
  type Point,
  rectFromPoints,
  type Shape,
  type Size,
  strokeWidth,
} from "./geometry";
import type { TextKey } from "./i18n";
import { icon, type IconName } from "./icons";
import { exportPng, renderScene, TEXT_LINE_HEIGHT, textFont } from "./render";

export type Tool = "pen" | "arrow" | "rect" | "circle" | "line" | "text" | "blur" | "crop";

const TOOLS: readonly { tool: Tool; key: string; icon: IconName }[] = [
  { tool: "pen", key: "p", icon: "pen" },
  { tool: "arrow", key: "a", icon: "arrow" },
  { tool: "rect", key: "r", icon: "rect" },
  { tool: "circle", key: "o", icon: "circle" },
  { tool: "line", key: "l", icon: "line" },
  { tool: "text", key: "t", icon: "text" },
  { tool: "blur", key: "b", icon: "blur" },
  { tool: "crop", key: "c", icon: "crop" },
];

export const COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#ffffff", "#111111"] as const;

/** How the Ctrl/Cmd shortcuts read in tooltips. */
const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";

export type Translate = (key: TextKey, values?: Readonly<Record<string, string>>) => string;

export interface EditorOptions {
  doc: Document;
  image: CanvasImageSource;
  size: Size;
  /** File name stem for downloads and the composer attachment. */
  name: string;
  t: Translate;
  /** Null when no message box is around to take the image: only Copy and Download remain. */
  send: ((png: Blob, replaceOriginal: boolean) => Promise<void>) | null;
  /** Offer to replace the composer image the editor was opened from. */
  canReplace: boolean;
  onClose?: () => void;
}

export interface EditorHandle {
  readonly root: HTMLElement;
  close(): void;
}

type Draft =
  | { kind: "shape"; shape: Shape }
  | { kind: "crop"; from: Point; to: Point };

interface TextEdit {
  at: Point;
  color: string;
  size: number;
  input: HTMLTextAreaElement;
}

export function openEditor(options: EditorOptions): EditorHandle {
  const { doc, image, size, t } = options;
  const history = new History();
  let tool: Tool = "arrow";
  let color: string = COLORS[0];
  let step: 1 | 2 | 3 = 2;
  let draft: Draft | null = null;
  let textEdit: TextEdit | null = null;
  /** Fits the image to the stage; `zoom` multiplies it, and `pan` moves the zoomed image. */
  let scale = 1;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  const screenScale = () => scale * zoom;
  let busy = false;
  let replaceOriginal = options.canReplace;
  let closed = false;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    return node;
  };

  const button = (label: string, iconName: IconName | null, onClick: () => void, text?: string, shortcut?: string) => {
    const node = el("button", "pim-btn");
    node.type = "button";
    node.title = shortcut ? `${label} (${shortcut})` : label;
    node.setAttribute("aria-label", label);
    if (iconName) node.innerHTML = icon(iconName);
    if (text) node.append(doc.createTextNode(text));
    node.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
    });
    return node;
  };

  // ── Layout ──────────────────────────────────────────────────────────────────────────────────
  const root = el("div", "pim-overlay");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", t("editorTitle"));
  root.dataset.testid = "image-markup-editor";

  const toolbar = el("div", "pim-toolbar");

  // Tools and colors show only the current one; the button opens the rest above it.
  interface Menu {
    group: HTMLElement;
    toggle: HTMLButtonElement;
    panel: HTMLElement;
  }
  const menus: Menu[] = [];
  const menu = (label: string, testid: string): Menu => {
    const group = el("div", "pim-group pim-menu");
    const panel = el("div", "pim-palette");
    panel.hidden = true;
    const entry: Menu = { group, panel, toggle: button(label, null, () => openMenu(panel.hidden ? entry : null)) };
    entry.toggle.dataset.testid = testid;
    entry.toggle.setAttribute("aria-expanded", "false");
    group.append(entry.toggle, panel);
    menus.push(entry);
    return entry;
  };

  const toolMenu = menu(t("toolMenu"), "image-markup-tool");
  const toolButtons = new Map<Tool, HTMLButtonElement>();
  for (const entry of TOOLS) {
    const node = button(`${t(`tools.${entry.tool}`)} (${entry.key.toUpperCase()})`, entry.icon, () => {
      setTool(entry.tool);
      openMenu(null);
    });
    node.dataset.tool = entry.tool;
    toolButtons.set(entry.tool, node);
    toolMenu.panel.append(node);
  }

  const colorMenu = menu(t("colors"), "image-markup-color");
  const currentSwatch = el("span", "pim-swatch");
  colorMenu.toggle.append(currentSwatch);
  colorMenu.toggle.title = `${t("colors")} (1–6)`;
  const colorButtons = new Map<string, HTMLButtonElement>();
  COLORS.forEach((value, index) => {
    const node = button(t("color", { color: value }), null, () => {
      setColor(value);
      openMenu(null);
    }, undefined, String(index + 1));
    const swatch = el("span", "pim-swatch");
    swatch.style.background = value;
    node.append(swatch);
    colorButtons.set(value, node);
    colorMenu.panel.append(node);
  });

  const DOT_SIZES = [5, 9, 14];
  const sizeMenu = menu(t("sizeMenu"), "image-markup-size");
  const currentDot = el("span", "pim-dot");
  sizeMenu.toggle.append(currentDot);
  const sizeButtons = new Map<number, HTMLButtonElement>();
  for (const value of [1, 2, 3] as const) {
    const node = button(t(`sizes.${value}`), null, () => {
      step = value;
      sync();
      openMenu(null);
    }, undefined, "[ ]");
    const dot = el("span", "pim-dot");
    dot.style.width = dot.style.height = `${DOT_SIZES[value - 1]}px`;
    node.append(dot);
    sizeButtons.set(value, node);
    sizeMenu.panel.append(node);
  }

  const undoButton = button(t("undo"), "undo", () => undo(), undefined, `${MOD}Z`);
  const redoButton = button(t("redo"), "redo", () => redo(), undefined, `${MOD}⇧Z`);
  const zoomOutButton = button(t("zoomOut"), "zoomOut", () => setZoom(zoom / 1.25), undefined, `${MOD}-`);
  const zoomInButton = button(t("zoomIn"), "zoomIn", () => setZoom(zoom * 1.25), undefined, `${MOD}+`);
  const zoomResetButton = button(t("zoomReset"), "zoomReset", () => setZoom(1), undefined, `${MOD}0`);

  const replaceLabel = el("label", "pim-check");
  const replaceBox = el("input");
  replaceBox.type = "checkbox";
  replaceBox.checked = replaceOriginal;
  replaceBox.addEventListener("change", () => {
    replaceOriginal = replaceBox.checked;
  });
  replaceLabel.append(replaceBox, doc.createTextNode(t("replaceOriginal")));

  const cancelButton = button(t("cancel"), "close", () => close(), undefined, "Esc");
  const canCopy = typeof ClipboardItem !== "undefined" && !!doc.defaultView?.navigator.clipboard?.write;
  const copyButton = button(t("copy"), "copy", () => void copy(), undefined, `${MOD}C`);
  const downloadButton = button(t("download"), "download", () => void download(), undefined, `${MOD}S`);
  const sendButton = button(t("send"), null, () => void send(), t("send"), `${MOD}Enter`);
  sendButton.classList.add("pim-primary");
  sendButton.dataset.testid = "image-markup-send";

  toolbar.append(toolMenu.group, colorMenu.group, sizeMenu.group);
  toolbar.append(el("div", "pim-sep"), undoButton, redoButton, el("div", "pim-sep"), zoomOutButton, zoomInButton, zoomResetButton);
  toolbar.append(el("div", "pim-spacer"));
  if (options.send && options.canReplace) toolbar.append(replaceLabel);
  toolbar.append(cancelButton);
  if (canCopy) toolbar.append(copyButton);
  toolbar.append(downloadButton);
  if (options.send) toolbar.append(sendButton);

  const stage = el("div", "pim-stage");
  const canvas = el("canvas", "pim-canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.dataset.testid = "image-markup-canvas";
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  stage.append(canvas);

  const status = el("div", "pim-status");
  status.setAttribute("aria-live", "polite");
  if (!options.send) setStatus(t("errors.noComposer"), "info");

  // The toolbar sits below the image: at the top it ran under the macOS window buttons.
  root.append(stage, status, toolbar);
  root.addEventListener("pointerdown", (event) => {
    if (!menus.some((entry) => entry.group.contains(event.target as Node))) openMenu(null);
  });
  doc.body.append(root);

  // ── Drawing ─────────────────────────────────────────────────────────────────────────────────
  function draw(): void {
    const shapes = history.scene.shapes;
    const pending = draft?.kind === "shape" ? [...shapes, draft.shape] : shapes;
    renderScene(ctx!, image, size, pending);
    const crop = draft?.kind === "crop" ? clampRect(rectFromPoints(draft.from, draft.to), size) : history.scene.crop;
    if (crop) {
      ctx!.save();
      ctx!.fillStyle = "rgba(0,0,0,0.55)";
      ctx!.beginPath();
      ctx!.rect(0, 0, size.width, size.height);
      ctx!.rect(crop.x, crop.y, crop.width, crop.height);
      ctx!.fill("evenodd");
      ctx!.strokeStyle = "#ffffff";
      ctx!.lineWidth = Math.max(1, 1.5 / screenScale());
      ctx!.setLineDash([6 / screenScale(), 4 / screenScale()]);
      ctx!.strokeRect(crop.x, crop.y, crop.width, crop.height);
      ctx!.restore();
    }
  }

  function layout(): void {
    const box = stage.getBoundingClientRect();
    const available = { width: Math.max(1, box.width - 32), height: Math.max(1, box.height - 32) };
    scale = fitScale(size, available);
    applyZoom();
  }

  function applyZoom(): void {
    canvas.style.width = `${Math.round(size.width * screenScale())}px`;
    canvas.style.height = `${Math.round(size.height * screenScale())}px`;
    canvas.style.transform = pan.x || pan.y ? `translate(${pan.x}px, ${pan.y}px)` : "";
    if (textEdit) placeTextInput(textEdit);
    draw();
  }

  /** 1 fits the image to the window; up to 8 times that. Back at 1 the image is centered again. */
  function setZoom(next: number): void {
    zoom = Math.min(8, Math.max(1, next));
    if (zoom === 1) pan = { x: 0, y: 0 };
    applyZoom();
  }

  function sync(): void {
    for (const [value, node] of toolButtons) node.setAttribute("aria-pressed", String(value === tool));
    toolMenu.toggle.innerHTML = icon(TOOLS.find((entry) => entry.tool === tool)!.icon);
    toolMenu.toggle.title = `${t(`tools.${tool}`)} (${TOOLS.map((entry) => entry.key.toUpperCase()).join(" ")})`;
    for (const [value, node] of colorButtons) node.setAttribute("aria-pressed", String(value === color));
    currentSwatch.style.background = color;
    for (const [value, node] of sizeButtons) node.setAttribute("aria-pressed", String(value === step));
    currentDot.style.width = currentDot.style.height = `${DOT_SIZES[step - 1]}px`;
    sizeMenu.toggle.title = `${t(`sizes.${step}`)} ([ ])`;
    canvas.dataset.tool = tool;
    undoButton.disabled = !history.canUndo || busy;
    redoButton.disabled = !history.canRedo || busy;
    for (const node of [sendButton, copyButton, downloadButton]) node.disabled = busy;
    if (textEdit) {
      textEdit.size = fontSize(size, step);
      placeTextInput(textEdit);
    }
    draw();
  }

  function setTool(next: Tool): void {
    commitText();
    tool = next;
    sync();
  }

  /** Opens one menu and closes the others; null closes them all. */
  function openMenu(open: Menu | null): void {
    for (const entry of menus) {
      entry.panel.hidden = entry !== open;
      entry.toggle.setAttribute("aria-expanded", String(entry === open));
    }
  }

  function setColor(next: string): void {
    color = next;
    if (textEdit) textEdit.color = next;
    sync();
  }

  function setStatus(message: string, kind: "error" | "info" = "error"): void {
    status.textContent = message;
    status.dataset.kind = kind;
  }

  // ── Pointer input ───────────────────────────────────────────────────────────────────────────
  function toImage(event: PointerEvent | MouseEvent): Point {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * size.width;
    const y = ((event.clientY - rect.top) / Math.max(rect.height, 1)) * size.height;
    return clampPoint({ x, y }, size);
  }

  let spaceDown = false;
  let panning: { x: number; y: number; from: { x: number; y: number } } | null = null;

  canvas.addEventListener("pointerdown", (event) => {
    if (busy) return;
    // The middle button, or the left one while space is held, moves the zoomed image.
    if (event.button === 1 || (event.button === 0 && spaceDown)) {
      event.preventDefault();
      canvas.setPointerCapture?.(event.pointerId);
      panning = { x: event.clientX, y: event.clientY, from: pan };
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault();
    const point = toImage(event);
    if (tool === "text") {
      // A click outside the box being typed in finishes it, like most editors.
      if (textEdit) {
        commitText();
        return;
      }
      startText(point);
      return;
    }
    commitText();
    canvas.setPointerCapture?.(event.pointerId);
    const width = strokeWidth(size, step);
    if (tool === "pen") draft = { kind: "shape", shape: { kind: "pen", color, width, points: [point] } };
    else if (tool === "arrow") draft = { kind: "shape", shape: { kind: "arrow", color, width, from: point, to: point } };
    else if (tool === "rect") draft = { kind: "shape", shape: { kind: "rect", color, width, from: point, to: point } };
    else if (tool === "circle") draft = { kind: "shape", shape: { kind: "circle", color, width, from: point, to: point } };
    else if (tool === "line") draft = { kind: "shape", shape: { kind: "line", color, width, from: point, to: point } };
    else if (tool === "blur") draft = { kind: "shape", shape: { kind: "blur", from: point, to: point } };
    else draft = { kind: "crop", from: point, to: point };
    draw();
  });

  canvas.addEventListener("pointermove", (event) => {
    if (panning) {
      pan = { x: panning.from.x + event.clientX - panning.x, y: panning.from.y + event.clientY - panning.y };
      applyZoom();
      return;
    }
    if (!draft) return;
    // macOS/Electron occasionally delivers a synthetic pointermove with no buttons pressed
    // and stale coordinates near the window's top-left corner mid-drag. Appending it would
    // bend the stroke to (0,0), so moves without a held button are ignored while drawing.
    if (event.buttons === 0) return;
    const point = toImage(event);
    if (draft.kind === "crop") draft = { ...draft, to: point };
    else if (draft.shape.kind === "pen") draft = { kind: "shape", shape: { ...draft.shape, points: [...draft.shape.points, point] } };
    else if (draft.shape.kind !== "text") draft = { kind: "shape", shape: { ...draft.shape, to: point } };
    draw();
  });

  const finishDrag = () => {
    if (panning) {
      panning = null;
      return;
    }
    if (!draft) return;
    const done = draft;
    draft = null;
    const scene = history.scene;
    if (done.kind === "crop") {
      const crop = isMeaningfulDrag(done.from, done.to, 8 / screenScale()) ? clampRect(rectFromPoints(done.from, done.to), size) : null;
      // A click with the crop tool clears the crop.
      if (crop || scene.crop) history.push({ ...scene, crop });
    } else {
      const shape = done.shape;
      const keep = shape.kind === "pen" || (shape.kind !== "text" && isMeaningfulDrag(shape.from, shape.to, 3 / screenScale()));
      if (keep) history.push({ ...scene, shapes: [...scene.shapes, shape] });
    }
    sync();
  };
  canvas.addEventListener("pointerup", finishDrag);
  canvas.addEventListener("pointercancel", finishDrag);

  // ── Text ────────────────────────────────────────────────────────────────────────────────────
  function startText(at: Point): void {
    const input = el("textarea", "pim-text");
    input.rows = 1;
    input.spellcheck = false;
    input.placeholder = t("textPlaceholder");
    input.dataset.testid = "image-markup-text";
    textEdit = { at, color, size: fontSize(size, step), input };
    input.addEventListener("input", () => textEdit && placeTextInput(textEdit));
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        cancelText();
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        commitText();
      }
    });
    input.addEventListener("blur", () => commitText());
    stage.append(input);
    placeTextInput(textEdit);
    // The pointerdown that started this is cancelled, so focus stays here; the second try covers
    // engines that move focus anyway once the press ends.
    input.focus();
    setTimeout(() => {
      if (textEdit?.input === input && doc.activeElement !== input) input.focus();
    }, 0);
  }

  function placeTextInput(edit: TextEdit): void {
    const canvasBox = canvas.getBoundingClientRect();
    const stageBox = stage.getBoundingClientRect();
    const px = edit.size * screenScale();
    const { input } = edit;
    input.style.left = `${canvasBox.left - stageBox.left + edit.at.x * screenScale()}px`;
    input.style.top = `${canvasBox.top - stageBox.top + edit.at.y * screenScale()}px`;
    input.style.font = textFont(px);
    input.style.lineHeight = String(TEXT_LINE_HEIGHT);
    input.style.color = edit.color;
    const lines = input.value.split("\n");
    input.style.height = `${Math.ceil(lines.length * px * TEXT_LINE_HEIGHT) + 4}px`;
    const longest = Math.max(4, ...lines.map((line) => line.length));
    input.style.width = `${Math.ceil(longest * px * 0.62) + 12}px`;
  }

  function commitText(): void {
    const edit = textEdit;
    if (!edit) return;
    textEdit = null;
    edit.input.remove();
    const text = edit.input.value.replace(/\s+$/, "");
    if (text) {
      const scene = history.scene;
      history.push({ ...scene, shapes: [...scene.shapes, { kind: "text", color: edit.color, size: edit.size, at: edit.at, text }] });
    }
    sync();
  }

  function cancelText(): void {
    const edit = textEdit;
    if (!edit) return;
    textEdit = null;
    edit.input.remove();
    sync();
  }

  // ── Actions ─────────────────────────────────────────────────────────────────────────────────
  function undo(): void {
    commitText();
    history.undo();
    sync();
  }

  function redo(): void {
    commitText();
    history.redo();
    sync();
  }

  async function render(): Promise<Blob> {
    commitText();
    return exportPng(image, size, history.scene);
  }

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    setStatus("", "info");
    sync();
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      busy = false;
      if (!closed) sync();
    }
  }

  const send = () =>
    run(async () => {
      if (!options.send) return;
      const png = await render();
      await options.send(png, replaceOriginal && options.canReplace);
      close();
    });

  const copy = () =>
    run(async () => {
      const png = await render();
      await doc.defaultView!.navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setStatus(t("copied"), "info");
    });

  const download = () =>
    run(async () => {
      const png = await render();
      const url = URL.createObjectURL(png);
      const link = el("a");
      link.href = url;
      link.download = `${options.name}.png`;
      doc.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });

  // ── Keyboard ────────────────────────────────────────────────────────────────────────────────
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === " ") spaceDown = true;
    if (textEdit && event.target === textEdit.input) return;
    const mod = event.metaKey || event.ctrlKey;
    let handled = true;
    if (event.key === "Escape") {
      if (menus.some((entry) => !entry.panel.hidden)) openMenu(null);
      else close();
    }
    else if (mod && event.key === "Enter") void send();
    else if (mod && event.key.toLowerCase() === "z") (event.shiftKey ? redo : undo)();
    else if (mod && event.key.toLowerCase() === "y") redo();
    else if (mod && event.key.toLowerCase() === "c" && canCopy) void copy();
    else if (mod && event.key.toLowerCase() === "s") void download();
    else if (mod && (event.key === "=" || event.key === "+")) setZoom(zoom * 1.25);
    else if (mod && event.key === "-") setZoom(zoom / 1.25);
    else if (mod && event.key === "0") setZoom(1);
    else if (event.key === " ") {
      // Held for panning; keeps the focused toolbar button from being pressed.
    }
    else if (!mod && !event.altKey) {
      const entry = TOOLS.find((item) => item.key === event.key.toLowerCase());
      const colorIndex = Number(event.key) - 1;
      if (entry) setTool(entry.tool);
      else if (colorIndex >= 0 && colorIndex < COLORS.length) setColor(COLORS[colorIndex]!);
      else if (event.key === "[" || event.key === "]") {
        step = Math.min(3, Math.max(1, step + (event.key === "]" ? 1 : -1))) as 1 | 2 | 3;
        sync();
      } else handled = false;
    } else handled = false;
    // While the editor is open, the app behind it gets no keys.
    event.stopPropagation();
    if (handled) event.preventDefault();
  };
  doc.addEventListener("keydown", onKeyDown, true);
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === " ") spaceDown = false;
  };
  doc.addEventListener("keyup", onKeyUp, true);
  // A trackpad pinch arrives as a wheel event with ctrlKey and zooms faster; the scroll wheel zooms
  // in gentler steps. Each event is capped, so a fast gesture does not jump to the limit.
  stage.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 100 : 1;
      const amount = Math.max(-60, Math.min(60, event.deltaY * unit));
      setZoom(zoom * Math.exp(-amount * (event.ctrlKey ? 0.0018 : 0.0006)));
    },
    { passive: false },
  );

  const view = doc.defaultView;
  const resizeObserver = view && "ResizeObserver" in view ? new view.ResizeObserver(() => layout()) : null;
  resizeObserver?.observe(stage);
  view?.addEventListener("resize", layout);

  function close(): void {
    if (closed) return;
    closed = true;
    doc.removeEventListener("keydown", onKeyDown, true);
    doc.removeEventListener("keyup", onKeyUp, true);
    resizeObserver?.disconnect();
    view?.removeEventListener("resize", layout);
    root.remove();
    options.onClose?.();
  }

  sync();
  layout();
  root.tabIndex = -1;
  root.focus();

  return { root, close };
}

