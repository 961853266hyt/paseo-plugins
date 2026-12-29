// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Comment } from "../shared/design";
import type { DesignView } from "../shared/rpc";
import { type CanvasApi, type CanvasHandle, mountCanvas } from "../client/canvas";

const theme = {
  surface0: "#fff",
  surface1: "#fafafa",
  surface2: "#eee",
  border: "#ddd",
  foreground: "#111",
  foregroundMuted: "#666",
  accent: "#20744a",
  accentForeground: "#fff",
  statusSuccess: "#0a0",
  statusWarning: "#aa0",
  statusDanger: "#a00",
};

const t = (key: string, values?: Record<string, string>) => (values ? `${key}:${JSON.stringify(values)}` : key);

const comment: Comment = {
  id: "c-aaaa1111",
  number: 1,
  body: "Bigger",
  anchor: { artboardId: "desktop", dcId: "cta", path: "body > button:nth-of-type(1)", tag: "button", text: "Buy", html: "<button>", rect: { x: 0, y: 0, width: 10, height: 10 } },
  status: "pending",
  createdAt: 1,
};

function design(comments: Comment[]): DesignView {
  return {
    slug: "pricing",
    manifest: {
      version: 1,
      title: "Pricing",
      kind: "prototype",
      artboards: [{ id: "desktop", title: "Desktop", file: "desktop.html", width: 1200 }],
    },
    error: null,
    artboards: [{ id: "desktop", title: "Desktop", file: "desktop.html", width: 1200, html: "<!doctype html><p>Hi</p>", error: null, version: "v1", source: "s1" }],
    comments,
    tweakValues: {},
    version: "d1",
  };
}

function fakeApi(view: DesignView | null): CanvasApi & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    listDesigns: async () =>
      view
        ? { initialized: true, designs: [{ slug: "pricing", title: "Pricing", kind: "prototype", artboards: 1, openComments: 1, error: null }], version: "l1" }
        : { initialized: false, designs: [], version: "l0" },
    getDesign: async () => view!,
    getDesignVersion: async () => view!.version,
    addComment: vi.fn(),
    updateComment: vi.fn(),
    deleteComment: vi.fn(),
    markSent: vi.fn(async () => {}),
    moveElement: vi.fn(async () => ({ source: "s2", version: "v2" })),
    moveArtboard: vi.fn(async () => {}),
    editText: vi.fn(async () => ({ source: "s3", version: "v3" })),
    saveTweaks: vi.fn(async (_slug: string, values: Record<string, unknown>) => ({ values: values as never, versions: { desktop: "v4" } })),
    sendToAgent: vi.fn(async (text: string) => {
      sent.push(text);
    }),
    startDesign: vi.fn(async () => {}),
    renameDesign: vi.fn(async () => {}),
    deleteDesign: vi.fn(async (slug: string) => `design/.trash/${slug}-2026-11-05T00-00-00Z`),
    exportDesign: vi.fn(async (slug: string) => ({ fileName: `${slug}.zip`, base64: "UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==" })),
    importDesign: vi.fn(async () => ({ slug: "pricing", title: "Pricing", kept: [] as string[] })),
    pickZip: vi.fn(async () => new Blob(["zip"])),
  };
}

let handle: CanvasHandle | null = null;
afterEach(() => {
  handle?.destroy();
  handle = null;
  document.body.innerHTML = "";
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function mount(api: CanvasApi, pollMs = 60_000) {
  const host = document.createElement("div");
  document.body.append(host);
  handle = mountCanvas({ host, t, api, theme, initialSlug: null, onSlugChange: () => {}, pollMs });
  return host;
}

describe("canvas", () => {
  test("with no designs it asks for a brief and hands it to the agent", async () => {
    const api = fakeApi(null);
    const host = mount(api);
    await settle();
    const card = host.querySelector('[data-testid="design-canvas-new"]');
    expect(card?.textContent).toContain("emptyTitle");
    const area = card!.querySelector("textarea")!;
    area.value = "A pricing page";
    (card!.querySelector(".dc-primary") as HTMLButtonElement).click();
    await settle();
    expect(api.startDesign).toHaveBeenCalledWith("A pricing page");
  });

  test("polling the empty list keeps a half-typed brief", async () => {
    const api = fakeApi(null);
    const listDesigns = vi.spyOn(api, "listDesigns");
    const host = mount(api, 5);
    await settle();
    const area = host.querySelector('[data-testid="design-canvas-new"] textarea') as HTMLTextAreaElement;
    area.value = "A pricing page with";
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(listDesigns.mock.calls.length).toBeGreaterThan(1);
    expect(host.querySelectorAll('[data-testid="design-canvas-new"]')).toHaveLength(1);
    expect((host.querySelector('[data-testid="design-canvas-new"] textarea') as HTMLTextAreaElement).value).toBe("A pricing page with");
  });

  test("from the home screen: shows the design it is handed, then the new one an agent draws", async () => {
    const summary = (slug: string) => ({ slug, title: slug, kind: "prototype" as const, artboards: 1, openComments: 0, error: null });
    let slugs = ["alpha", "beta"];
    const api = fakeApi(design([]));
    api.listDesigns = async () => ({ initialized: true, designs: slugs.map(summary), version: slugs.join() });
    const getDesign = vi.spyOn(api, "getDesign");
    mount(api);
    await settle();
    expect(getDesign).toHaveBeenLastCalledWith("alpha");
    handle!.select("beta");
    await settle();
    expect(getDesign).toHaveBeenLastCalledWith("beta");
    handle!.expectNew(["alpha", "beta"]);
    await settle();
    expect(getDesign).toHaveBeenLastCalledWith("beta");
    slugs = ["alpha", "beta", "gamma"];
    handle!.expectNew(["alpha", "beta"]);
    await settle();
    expect(getDesign).toHaveBeenLastCalledWith("gamma");
  });

  test("shows each artboard in a sandboxed frame with the runtime and CSP", async () => {
    const host = mount(fakeApi(design([])));
    await settle();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-modals");
    expect(frame.srcdoc).toContain("Content-Security-Policy");
    expect(frame.srcdoc).toContain("design-canvas/1");
    expect(frame.srcdoc).toContain("<p>Hi</p>");
  });

  test("sends pending comments in one message, marks them sent, and is off while the agent works", async () => {
    const api = fakeApi(design([comment]));
    const host = mount(api);
    await settle();
    const send = host.querySelector('[data-testid="design-canvas-send"]') as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    handle!.setAgentStatus("running");
    expect(send.disabled).toBe(true);
    handle!.setAgentStatus("idle");
    send.click();
    await settle();
    expect(api.sent).toHaveLength(1);
    expect(api.sent[0]).toContain('#1 on Desktop (desktop.html)');
    expect(api.markSent).toHaveBeenCalledWith("pricing", ["c-aaaa1111"]);
    expect(send.disabled).toBe(true);
    expect(host.querySelector(".dc-num.sent")).not.toBeNull();
  });
});

describe("properties panel", () => {
  test("shows each artboard's named elements as a tree, selects from it, and shows the selection", async () => {
    const host = mount(fakeApi(design([])));
    await settle();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    const source = frame.contentWindow;
    if (!source) return; // happy-dom without iframe windows: covered by the browser check
    const toPage: { type: string; [key: string]: unknown }[] = [];
    source.postMessage = ((message: (typeof toPage)[number]) => toPage.push(message)) as typeof source.postMessage;
    const say = (data: object) => window.dispatchEvent(new MessageEvent("message", { source, data: { mark: "design-canvas/1", ...data } }));
    say({ type: "ready", height: 400 });
    const pane = host.querySelector('[data-testid="design-canvas-properties"]') as HTMLElement;
    const rows = () => [...pane.querySelectorAll(".dc-tree-row")].map((row) => `${row.getAttribute("style")?.match(/\d+/)?.[0]} ${row.textContent}`);
    const props = pane.querySelector(".dc-props") as HTMLElement;

    (host.querySelector('[data-testid="design-canvas-panel"]') as HTMLButtonElement).click();
    (host.querySelector('.dc-side-head [data-side="properties"]') as HTMLButtonElement).click();
    expect(host.querySelector<HTMLElement>(".dc-side-head .dc-tab.dc-on")?.dataset.side).toBe("properties");
    expect(toPage.filter((m) => m.type === "layers").at(-1)).toMatchObject({ on: true });
    say({
      type: "layers",
      nodes: [
        { id: "hero", tag: "main", parent: -1 },
        { id: "cta", tag: "button", parent: 0 },
        { id: "foot", tag: "footer", parent: -1 },
      ],
    });
    expect(rows()).toEqual(["6 Desktop", "20 heromain", "34 ctabutton", "20 footfooter"]);

    // Folding a row hides what it holds, and the keys stay with the canvas.
    const foldHero = pane.querySelector('[data-layer="desktop/hero"] .dc-tree-fold') as HTMLButtonElement;
    foldHero.focus();
    foldHero.click();
    expect(rows()).toEqual(["6 Desktop", "20 heromain", "20 footfooter"]);
    expect(document.activeElement).toBe(host.querySelector(".dc-root"));
    (pane.querySelector('[data-layer="desktop/hero"] .dc-tree-fold') as HTMLButtonElement).click();

    const cta = () => pane.querySelector('[data-layer="desktop/cta"]') as HTMLElement;
    cta().dispatchEvent(new PointerEvent("pointerenter"));
    expect(toPage.at(-1)).toMatchObject({ type: "point", id: "cta" });
    host.querySelector<HTMLElement>('[data-tool="comment"]')!.click();
    cta().click();
    expect(host.querySelector(".dc-btn.dc-on[data-tool]")?.getAttribute("data-tool")).toBe("move");
    expect(toPage.at(-1)).toMatchObject({ type: "select", id: "cta" });
    // The page takes the keys, so the arrows nudge what the row selected.
    expect(document.activeElement).toBe(frame);

    expect(props.hidden).toBe(true);
    const styles = { color: "rgb(0, 0, 0)", "background-color": "rgba(0, 0, 0, 0)", padding: "8px 16px", margin: "0px", "font-family": '"Inter", sans-serif', "font-size": "13.3333px", "font-weight": "600", "line-height": "normal", "border-radius": "0px", opacity: "1", display: "inline-block" };
    say({ type: "selection", node: { id: "cta", tag: "button", text: "Buy", rect: { x: 40.4, y: 120, width: 80, height: 32.6 }, styles } });
    expect(cta().classList.contains("dc-on")).toBe(true);
    expect(props.hidden).toBe(false);
    const shown = [...props.querySelectorAll(".dc-props-label")].map((label) => `${label.textContent}=${label.nextElementSibling?.textContent}`);
    expect(shown).toEqual([
      "propPosition=40, 120",
      "propSize=80 × 33",
      "propText=Buy",
      "propFont=Inter · 13.3px · 600",
      "propColor=rgb(0, 0, 0)",
      "propPadding=8px 16px",
      "propDisplay=inline-block",
    ]);

    say({ type: "selection", node: null });
    expect(props.hidden).toBe(true);
    expect(cta().classList.contains("dc-on")).toBe(false);

    (host.querySelector('.dc-side-head [aria-label="close"]') as HTMLButtonElement).click();
    expect(toPage.filter((m) => m.type === "layers").at(-1)).toMatchObject({ on: false });
  });
});

describe("side panel", () => {
  async function setup() {
    const host = mount(fakeApi(design([comment])));
    await settle();
    const root = host.querySelector('[data-testid="design-canvas"]') as HTMLElement;
    const side = host.querySelector(".dc-side") as HTMLElement;
    const toggle = (name: string) => host.querySelector(`.dc-side-head [data-side="${name}"]`) as HTMLButtonElement;
    const panel = host.querySelector('[data-testid="design-canvas-panel"]') as HTMLButtonElement;
    const key = (k: string) => root.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    const shown = () => (side.hidden ? null : host.querySelector<HTMLElement>(".dc-side-head .dc-tab.dc-on")?.dataset.side);
    return { host, side, toggle, panel, key, shown };
  }

  test("one toolbar button opens and closes the panel; the tabs along its top pick what it shows", async () => {
    const { host, toggle, panel, shown } = await setup();
    expect(host.querySelectorAll(".dc-toolbar [data-side]")).toHaveLength(0);
    expect([...host.querySelectorAll(".dc-toolbar .dc-btn")].some((b) => b.textContent === "newDesign")).toBe(false);
    expect([...host.querySelectorAll(".dc-side-head [data-side]")].map((b) => (b as HTMLElement).dataset.side)).toEqual(["properties", "tweaks", "comments"]);
    expect(toggle("comments").querySelector(".dc-badge")?.textContent).toBe("1");
    expect(toggle("tweaks").querySelector(".dc-badge")).toBeNull();
    expect(shown()).toBeNull();
    panel.click();
    expect(shown()).toBe("comments");
    expect(panel.classList.contains("dc-on")).toBe(true);
    toggle("tweaks").click();
    expect(shown()).toBe("tweaks");
    expect(toggle("tweaks").classList.contains("dc-on")).toBe(true);
    expect(toggle("comments").classList.contains("dc-on")).toBe(false);
    expect((host.querySelector(".dc-pane-bar .dc-check")!.closest(".dc-pane") as HTMLElement).hidden).toBe(true);
    // Clicking the shown one keeps it.
    toggle("tweaks").click();
    expect(shown()).toBe("tweaks");
    panel.click();
    expect(shown()).toBeNull();
    expect(panel.classList.contains("dc-on")).toBe(false);
    // It opens again on what it showed last.
    panel.click();
    expect(shown()).toBe("tweaks");
    toggle("comments").click();
    expect((host.querySelector(".dc-pane-bar .dc-check")!.closest(".dc-pane") as HTMLElement).hidden).toBe(false);
    (host.querySelector('.dc-side-head [aria-label="close"]') as HTMLButtonElement).click();
    expect(shown()).toBeNull();
  });

  test("the Comment tool brings up the comments, and leaving it puts back the panel it replaced", async () => {
    const { toggle, key, shown } = await setup();
    expect(shown()).toBeNull();
    key("c");
    expect(shown()).toBe("comments");
    key("v");
    expect(shown()).toBeNull();
    toggle("tweaks").click();
    key("c");
    expect(shown()).toBe("comments");
    key("Escape");
    expect(shown()).toBe("tweaks");
    // Picking a panel while in the Comment tool keeps it afterwards.
    key("c");
    toggle("comments").click();
    toggle("comments").click();
    key("v");
    expect(shown()).toBe("comments");
  });
});

describe("tools", () => {
  test("icon buttons carry their own tooltip with the shortcut, not a native title", async () => {
    const host = mount(fakeApi(design([])));
    await settle();
    const preview = host.querySelector('[data-tool="preview"]') as HTMLElement;
    expect(preview.dataset.tip).toBe("toolPreview");
    expect(preview.dataset.key).toBe("P");
    expect(preview.getAttribute("aria-label")).toBe("toolPreview (P)");
    expect(host.querySelectorAll(".dc-icon[title]")).toHaveLength(0);
  });

  test("V, H, C and P switch tools; Hand makes the artboards let the pointer through", async () => {
    const host = mount(fakeApi(design([])));
    await settle();
    const root = host.querySelector('[data-testid="design-canvas"]') as HTMLElement;
    const on = () => (host.querySelector(".dc-btn.dc-on[data-tool]") as HTMLElement | null)?.dataset.tool;
    expect(on()).toBe("move");
    for (const [key, tool] of [["h", "hand"], ["c", "comment"], ["p", "preview"], ["v", "move"]] as const) {
      root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      expect(on()).toBe(tool);
      expect(host.querySelector(".dc-world")!.classList.contains("dc-panning")).toBe(tool === "hand");
    }
  });

  test("a middle-button drag that began over an artboard pans the canvas", async () => {
    const host = mount(fakeApi(design([])));
    await settle();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    const source = frame.contentWindow;
    if (!source) return; // happy-dom without iframe windows: covered by the browser check
    const world = host.querySelector(".dc-world") as HTMLElement;
    const pan = (phase: string, x: number, y: number) =>
      window.dispatchEvent(new MessageEvent("message", { source, data: { mark: "design-canvas/1", type: "pan", phase, x, y } }));
    const at = () => {
      const [, x, y] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(world.style.transform) ?? [];
      return [Number(x), Number(y)];
    };
    const pointer = (type: string, clientX: number, clientY: number, init: PointerEventInit) =>
      window.dispatchEvent(new PointerEvent(type, { pointerType: "mouse", clientX, clientY, ...init }));
    const start = at();
    pan("start", 10, 20);
    expect(world.classList.contains("dc-panning")).toBe(true);
    // The artboards let the pointer through, so the window follows the drag.
    pointer("pointermove", 100, 100, { buttons: 4 });
    const [x1 = 0, y1 = 0] = at();
    pointer("pointermove", 130, 80, { buttons: 4 });
    expect(at()).toEqual([x1 + 30, y1 - 20]);
    pointer("pointerup", 140, 80, { button: 1 });
    expect(at()).toEqual([x1 + 40, y1 - 20]);
    expect(world.classList.contains("dc-panning")).toBe(false);
    pointer("pointermove", 300, 300, { buttons: 0 });
    expect(at()).toEqual([x1 + 40, y1 - 20]);

    // Released where only the artboard heard it: the artboard ends the pan.
    pan("start", 10, 20);
    pan("end", 10, 20);
    expect(world.classList.contains("dc-panning")).toBe(false);
    pointer("pointermove", 500, 500, { buttons: 4 });
    expect(at()).toEqual([x1 + 40, y1 - 20]);
    expect(start).not.toEqual(at());
  });

  test("a move from a design is written once the nudges stop, and undo writes it back", async () => {
    const api = fakeApi(design([]));
    const host = mount(api);
    await settle();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    const source = frame.contentWindow;
    if (!source) return; // happy-dom without iframe windows: covered by the browser check
    const moved = (after: string) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          data: { mark: "design-canvas/1", type: "moved", dcId: "cta", before: { translate: "" }, after: { translate: after } },
        }),
      );
    moved("1px 0px");
    moved("2px 0px");
    await new Promise((resolve) => setTimeout(resolve, 320));
    expect(api.moveElement).toHaveBeenCalledTimes(1);
    expect(api.moveElement).toHaveBeenCalledWith("pricing", "desktop", "cta", { translate: "2px 0px" }, "s1");
    const root = host.querySelector('[data-testid="design-canvas"]') as HTMLElement;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    await settle();
    expect(api.moveElement).toHaveBeenLastCalledWith("pricing", "desktop", "cta", { translate: "" }, "s2");
  });
});

describe("text", () => {
  test("text edited in a page is written, and undo puts it back", async () => {
    const api = fakeApi(design([]));
    const host = mount(api);
    await settle();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    const source = frame.contentWindow;
    if (!source) return; // happy-dom without iframe windows: covered by the browser check
    const target = { dcId: "title", path: [], index: 0 };
    window.dispatchEvent(new MessageEvent("message", { source, data: { mark: "design-canvas/1", type: "text-edited", target, before: "Hi", after: "Hello" } }));
    await settle();
    expect(api.editText).toHaveBeenCalledWith("pricing", "desktop", target, "Hi", "Hello", "s1");
    const root = host.querySelector('[data-testid="design-canvas"]') as HTMLElement;
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    await settle();
    expect(api.editText).toHaveBeenLastCalledWith("pricing", "desktop", target, "Hello", "Hi", "s3");
  });
});

describe("tweaks panel", () => {
  function tweaked(): DesignView {
    const view = design([]);
    view.manifest!.tweaks = [
      { id: "gap", label: "Gap", type: "range", var: "--gap", min: 8, max: 48, step: 4, unit: "px", default: 24 },
      { id: "badge", label: "Badge", type: "toggle", var: "--badge", on: "inline-flex", off: "none", default: true },
    ];
    view.artboards[0]!.html = "<!doctype html><style>p { gap: var(--gap) }</style><p>Hi</p>";
    return view;
  }

  test("shows a control per tweak, warns about unused variables, and saves once the value settles", async () => {
    const api = fakeApi(tweaked());
    const host = mount(api);
    await settle();
    const pane = host.querySelector('[data-testid="design-canvas-tweaks"]') as HTMLElement;
    expect(pane.querySelectorAll(".dc-tweak")).toHaveLength(2);
    expect(pane.querySelector('[data-tweak="gap"] .dc-tweak-warn')).toBeNull();
    expect(pane.querySelector('[data-tweak="badge"] .dc-tweak-warn')?.textContent).toContain("--badge");
    const range = pane.querySelector('[data-tweak="gap"] input[type="range"]') as HTMLInputElement;
    range.value = "31";
    range.dispatchEvent(new Event("input"));
    range.value = "32";
    range.dispatchEvent(new Event("input"));
    expect(pane.querySelector('[data-tweak="gap"] .dc-tweak-value')?.textContent).toBe("32px");
    expect(api.saveTweaks).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(api.saveTweaks).toHaveBeenCalledTimes(1);
    expect(api.saveTweaks).toHaveBeenCalledWith("pricing", { gap: 32 });
    (pane.querySelector(".dc-tweak-actions .dc-btn:last-child") as HTMLButtonElement).click();
    await settle();
    expect(api.sent[0]).toContain("--gap = 32px (now 24px)");
  });

  test("with no tweaks it offers to ask the agent", async () => {
    const api = fakeApi(design([]));
    const host = mount(api);
    await settle();
    const pane = host.querySelector('[data-testid="design-canvas-tweaks"]') as HTMLElement;
    expect(pane.textContent).toContain("tweaksEmpty");
    (pane.querySelector(".dc-primary") as HTMLButtonElement).click();
    await settle();
    expect(api.sent[0]).toContain("design_set_tweaks");
  });
});

describe("design menu", () => {
  async function openMenu() {
    const api = fakeApi(design([comment]));
    const host = mount(api);
    await settle();
    const picker = host.querySelector('[data-testid="design-canvas-picker"]') as HTMLButtonElement;
    expect(picker.textContent).toContain("Pricing");
    picker.click();
    const menu = host.querySelector('[data-testid="design-canvas-menu"]') as HTMLElement;
    return { api, host, menu };
  }

  test("lists each design by its name only, with new design last", async () => {
    const { menu } = await openMenu();
    expect([...menu.querySelectorAll(".dc-menu-title")].map((n) => n.textContent)).toEqual(["Pricing", "newDesign", "importDesign"]);
    expect(menu.querySelector(".dc-menu-new .dc-menu-icon svg")).not.toBeNull();
  });

  test("the search field filters designs by name or folder; Enter opens the first match", async () => {
    const summary = (slug: string, title: string) => ({ slug, title, kind: "prototype" as const, artboards: 1, openComments: 0, error: null });
    const api = fakeApi(design([]));
    api.listDesigns = async () => ({
      initialized: true,
      designs: [summary("pricing", "Pricing"), summary("onboarding", "Sign up flow"), summary("settings", "Settings")],
      version: "l3",
    });
    const getDesign = vi.spyOn(api, "getDesign");
    const host = mount(api);
    await settle();
    (host.querySelector('[data-testid="design-canvas-picker"]') as HTMLButtonElement).click();
    const menu = host.querySelector('[data-testid="design-canvas-menu"]') as HTMLElement;
    const search = menu.querySelector('[data-testid="design-canvas-menu-search"]') as HTMLInputElement;
    expect(document.activeElement).toBe(search);
    const titles = () => [...menu.querySelectorAll(".dc-menu-item .dc-menu-title")].map((n) => n.textContent);
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event("input", { bubbles: true }));
    };
    type("SET");
    expect(titles()).toEqual(["Settings", "newDesign", "importDesign"]);
    type("onboard");
    expect(titles()).toEqual(["Sign up flow", "newDesign", "importDesign"]);
    type("zzz");
    expect(menu.querySelector(".dc-menu-none")?.textContent).toBe("noDesignsFound");
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(search.value).toBe("");
    expect(titles()).toHaveLength(5);
    type("sign");
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(host.querySelector('[data-testid="design-canvas-menu"]')).toBeNull();
    await settle();
    expect(getDesign).toHaveBeenLastCalledWith("onboarding");
  });

  test("Escape in an empty search field closes the menu", async () => {
    const { host, menu } = await openMenu();
    const search = menu.querySelector('[data-testid="design-canvas-menu-search"]') as HTMLInputElement;
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement?.closest(".dc-menu-item")?.getAttribute("data-design")).toBe("pricing");
    search.focus();
    search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(host.querySelector('[data-testid="design-canvas-menu"]')).toBeNull();
  });

  function pickFromMore(host: HTMLElement, menu: HTMLElement, index: number) {
    (menu.querySelector(".dc-more") as HTMLButtonElement).click();
    const rowMenu = host.querySelector('[data-testid="design-canvas-row-menu"]') as HTMLElement;
    const pick = rowMenu.querySelectorAll(".dc-menu-pick")[index] as HTMLButtonElement;
    // A real press: pointerdown first, which must not close the design menu under it.
    pick.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(host.querySelector('[data-testid="design-canvas-row-menu"]')).not.toBeNull();
    pick.click();
    expect(host.querySelector('[data-testid="design-canvas-row-menu"]')).toBeNull();
  }

  test("each row has one ⋯ button with rename, export and delete", async () => {
    const { host, menu } = await openMenu();
    expect(menu.querySelectorAll(".dc-menu-actions .dc-btn")).toHaveLength(1);
    const more = menu.querySelector(".dc-more") as HTMLButtonElement;
    more.click();
    const rowMenu = host.querySelector('[data-testid="design-canvas-row-menu"]') as HTMLElement;
    expect([...rowMenu.querySelectorAll(".dc-menu-title")].map((n) => n.textContent)).toEqual(["renameDesign", "exportDesign", "deleteConfirm"]);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    more.click();
    expect(host.querySelector('[data-testid="design-canvas-row-menu"]')).toBeNull();
  });

  test("exports the design as a zip download", async () => {
    const { api, host, menu } = await openMenu();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    pickFromMore(host, menu, 1);
    await settle();
    expect(api.exportDesign).toHaveBeenCalledWith("pricing");
    expect(click).toHaveBeenCalled();
    expect(host.querySelector(".dc-toast")?.textContent).toContain("pricing.zip");
    click.mockRestore();
  });

  test("imports a picked zip from the menu and shows the imported design", async () => {
    const { api, host, menu } = await openMenu();
    (menu.querySelector('[data-testid="design-canvas-import"]') as HTMLButtonElement).click();
    expect(host.querySelector('[data-testid="design-canvas-menu"]')).toBeNull();
    await settle();
    expect(api.pickZip).toHaveBeenCalled();
    expect(api.importDesign).toHaveBeenCalledWith(btoa("zip"));
    expect(host.querySelector(".dc-toast")?.textContent).toContain("designImported");
  });

  test("a cancelled pick imports nothing", async () => {
    const { api, menu } = await openMenu();
    vi.mocked(api.pickZip).mockResolvedValueOnce(null);
    (menu.querySelector('[data-testid="design-canvas-import"]') as HTMLButtonElement).click();
    await settle();
    expect(api.importDesign).not.toHaveBeenCalled();
  });

  test("renames in the row: Enter keeps the name, Escape puts it back", async () => {
    const { api, host, menu } = await openMenu();
    pickFromMore(host, menu, 0);
    let field = menu.querySelector(".dc-menu-field") as HTMLInputElement;
    field.value = "Nope";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(api.renameDesign).not.toHaveBeenCalled();
    expect(menu.querySelector(".dc-menu-field")).toBeNull();
    pickFromMore(host, menu, 0);
    field = menu.querySelector(".dc-menu-field") as HTMLInputElement;
    field.value = "  Pricing v2 ";
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle();
    expect(api.renameDesign).toHaveBeenCalledWith("pricing", "Pricing v2");
  });

  test("deletes after the row asks", async () => {
    const { api, host, menu } = await openMenu();
    pickFromMore(host, menu, 2);
    const asking = menu.querySelector(".dc-asking") as HTMLElement;
    expect(asking.textContent).toContain("deleteDesignTitle");
    expect(api.deleteDesign).not.toHaveBeenCalled();
    (asking.querySelector(".dc-mini-danger") as HTMLButtonElement).click();
    await settle();
    expect(api.deleteDesign).toHaveBeenCalledWith("pricing");
  });
});

describe("tweak reach", () => {
  test("shows what the pages counted, and lights up the tweaks driving the hovered element", async () => {
    const view = design([]);
    view.manifest!.tweaks = [{ id: "gap", label: "Gap", type: "range", var: "--gap", min: 8, max: 48, unit: "px", default: 24 }];
    view.artboards[0]!.html = "<!doctype html><style>p { gap: var(--gap) }</style><p>Hi</p>";
    const host = mount(fakeApi(view));
    await settle();
    (host.querySelector('.dc-side-head [data-side="tweaks"]') as HTMLButtonElement).click();
    const frame = host.querySelector("iframe.dc-board-frame") as HTMLIFrameElement;
    const source = frame.contentWindow;
    if (!source) return; // happy-dom without iframe windows: covered by the browser check
    const say = (data: object) => window.dispatchEvent(new MessageEvent("message", { source, data: { mark: "design-canvas/1", ...data } }));
    say({ type: "tweak-uses", counts: { "--gap": 4 } });
    const row = host.querySelector('[data-tweak="gap"]') as HTMLElement;
    expect(row.querySelector(".dc-tweak-uses")?.textContent).toBe('elements_other:{"count":"4"} · artboards_one:{"count":"1"}');
    say({ type: "tweak-hover", names: ["--gap"] });
    expect(row.classList.contains("dc-linked")).toBe(true);
    say({ type: "tweak-uses", counts: { "--gap": 0 } });
    expect(row.querySelector(".dc-tweak-warn")?.textContent).toContain("--gap");
  });
});

