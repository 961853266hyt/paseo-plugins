// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { RUNTIME_SOURCE } from "../client/runtime";
import { fromRuntimeSchema } from "../shared/runtime-protocol";

test("while the Properties panel is open, the page reports its named elements and the selection", async () => {
  document.body.innerHTML = `
    <main data-dc-id="hero">
      <div><section data-dc-id="card" style="padding: 8px; color: rgb(255, 0, 0)">
        <button data-dc-id="cta">Buy</button>
      </section></div>
      <p data-dc-id="note">Hi</p>
    </main>
    <footer data-dc-id="foot"></footer>`;
  const sent: { type: string; [key: string]: unknown }[] = [];
  window.postMessage = ((message: (typeof sent)[number]) => sent.push(message)) as typeof window.postMessage;
  new Function(RUNTIME_SOURCE)();
  const tell = (data: object) =>
    window.dispatchEvent(new MessageEvent("message", { source: window, data: { mark: "design-canvas/1", ...data } }));
  const tick = () => new Promise((resolve) => setTimeout(resolve, 60));
  const last = (type: string) => sent.filter((message) => message.type === type).at(-1);

  tell({ type: "mode", mode: "move" });
  await tick();
  expect(last("layers")).toBeUndefined();

  tell({ type: "layers", on: true });
  await tick();
  const layers = last("layers")!;
  expect(fromRuntimeSchema.safeParse(layers).success).toBe(true);
  expect(layers.nodes).toEqual([
    { id: "hero", tag: "main", parent: -1 },
    { id: "card", tag: "section", parent: 0 },
    { id: "cta", tag: "button", parent: 1 },
    { id: "note", tag: "p", parent: 0 },
    { id: "foot", tag: "footer", parent: -1 },
  ]);
  expect(last("selection")).toMatchObject({ node: null });

  tell({ type: "select", id: "card" });
  await tick();
  const selection = last("selection")!;
  expect(fromRuntimeSchema.safeParse(selection).success).toBe(true);
  expect(selection.node).toMatchObject({ id: "card", tag: "section", text: "Buy" });
  expect((selection.node as { styles: Record<string, string> }).styles.color).toBe("rgb(255, 0, 0)");

  // Unchanged: nothing more is sent.
  const count = sent.length;
  await tick();
  expect(sent.length).toBe(count);

  document.querySelector('[data-dc-id="note"]')!.remove();
  await new Promise((resolve) => setTimeout(resolve, 450));
  tell({ type: "point", id: "cta" });
  await tick();
  expect((last("layers")!.nodes as unknown[]).length).toBe(4);

  tell({ type: "mode", mode: "comment" });
  await tick();
  expect(last("selection")).toMatchObject({ node: null });

  tell({ type: "layers", on: false });
  await tick();
  const quiet = sent.length;
  document.body.append(Object.assign(document.createElement("div"), { innerHTML: '<i data-dc-id="new"></i>' }));
  await new Promise((resolve) => setTimeout(resolve, 450));
  tell({ type: "point", id: null });
  await tick();
  expect(sent.slice(quiet).filter((message) => message.type === "layers" || message.type === "selection")).toEqual([]);
});
