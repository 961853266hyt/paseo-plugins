import type { PluginWorkspaceLayoutState } from "@getpaseo/plugin/client";
import { describe, expect, it } from "vitest";
import { besideChat } from "../client/open";

function layout(panes: Array<[string, string[]]>, focused = panes[0]?.[0] ?? null): PluginWorkspaceLayoutState {
  return {
    panes: panes.map(([id, tabIds]) => ({ id, kind: "main", tabIds, activeTabId: tabIds[0] ?? null })),
    tabs: panes.flatMap(([paneId, tabIds]) =>
      tabIds.map((id) => ({
        id,
        paneId,
        panelId: id.startsWith("chat:") ? "paseo/agent" : "paseo/file",
        params: id.startsWith("chat:") ? { agentId: id.slice(5) } : {},
        locations: ["workspace"],
        title: id,
        modified: false,
      })),
    ),
    focusedPaneId: focused,
    focusedTabId: null,
    explorer: { visible: false },
  };
}

describe("besideChat", () => {
  it("splits the chat's pane to the right when it is the only pane", () => {
    expect(besideChat(layout([["p1", ["chat:a1", "chat:a2"]]]), "a1")).toEqual({ type: "split", paneId: "p1", side: "right" });
  });

  it("uses another pane when the workspace already has one", () => {
    const state = layout([["p1", ["file"]], ["p2", ["chat:a1"]]]);
    expect(besideChat(state, "a1")).toEqual({ type: "pane", paneId: "p1" });
  });

  it("goes beside the focused pane when the chat is not open", () => {
    expect(besideChat(layout([["p1", ["file"]]]), "a1")).toEqual({ type: "split", paneId: "p1", side: "right" });
  });

  it("falls back to the focused pane without one", () => {
    expect(besideChat(layout([], null), "a1")).toEqual({ type: "focused" });
  });
});
