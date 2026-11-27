// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { RUNTIME_SOURCE } from "../client/runtime";

test("the middle button starts a pan from over the page, and the page never sees it", () => {
  const sent: { type: string; phase?: string; x?: number; y?: number }[] = [];
  window.postMessage = ((message: (typeof sent)[number]) => sent.push(message)) as typeof window.postMessage;
  new Function(RUNTIME_SOURCE)();
  let pageHeard = 0;
  document.body.addEventListener("pointerdown", () => pageHeard++);
  document.body.addEventListener("auxclick", () => pageHeard++);
  const pans = () => sent.filter((message) => message.type === "pan").map(({ phase, x, y }) => [phase, x, y]);
  const fire = (type: string, init: PointerEventInit) => {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, ...init });
    document.body.dispatchEvent(event);
    return event;
  };

  expect(fire("pointerdown", { button: 1, buttons: 4, clientX: 10, clientY: 20 }).defaultPrevented).toBe(true);
  fire("pointermove", { buttons: 4, clientX: 15, clientY: 18 });
  fire("pointerup", { button: 1, buttons: 0, clientX: 16, clientY: 18 });
  expect(fire("mousedown", { button: 1 }).defaultPrevented).toBe(true);
  fire("auxclick", { button: 1 });
  expect(pans()).toEqual([["start", 10, 20], ["end", 16, 18]]);
  expect(pageHeard).toBe(0);

  // Released outside the window: the next move without the button ends the pan.
  fire("pointerdown", { button: 1, buttons: 4, clientX: 0, clientY: 0 });
  fire("pointermove", { buttons: 0, clientX: 5, clientY: 5 });
  fire("pointermove", { buttons: 0, clientX: 9, clientY: 9 });
  expect(pans().slice(2)).toEqual([["start", 0, 0], ["end", 5, 5]]);

  // The left button is the page's, or the tool's.
  fire("pointerdown", { button: 0, buttons: 1 });
  fire("pointermove", { buttons: 1 });
  expect(pans()).toHaveLength(4);
  expect(pageHeard).toBe(1);
});
