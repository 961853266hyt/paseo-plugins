import type { PluginClientContext } from "@getpaseo/plugin/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@getpaseo/plugin/client/ui", () => ({ ComposerPill: () => null }));

const { contributeDesignPills } = await import("../client/pills");

function fakeClient(withPillItems: boolean) {
  const cleanup = vi.fn();
  const list = vi.fn(() => new Promise(() => {}));
  const client = {
    paseo: { agents: { list } },
    rpc: vi.fn(),
    addComposerPill: vi.fn(),
    ...(withPillItems ? { addComposerPillItem: vi.fn(() => cleanup) } : {}),
  };
  return { client: client as unknown as PluginClientContext & typeof client, list, cleanup };
}

describe("Design pills", () => {
  it("leave the agent list alone when Paseo mounts pills per agent tab", () => {
    const { client, list, cleanup } = fakeClient(true);
    const stop = contributeDesignPills(client);
    expect(list).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
    expect(client.addComposerPillItem).toHaveBeenCalledWith(expect.objectContaining({ id: "design" }));
    stop();
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("watch the agent list on Paseo before 0.20", () => {
    const { client, list } = fakeClient(false);
    const stop = contributeDesignPills(client);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ subscribe: {} }));
    stop();
  });
});
