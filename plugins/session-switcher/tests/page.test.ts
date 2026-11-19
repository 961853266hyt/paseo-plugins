// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPage } from "../client/page";

const SERVER = "srv_1";
const WORKSPACE = "wks_a";

function tab(agentId: string, selected: boolean) {
  return `<div role="button" data-testid="workspace-tab-agent_${agentId}" aria-selected="${selected}">${agentId}</div>`;
}

/** The workspace on screen split in two panes, with the sidebar listing two projects. */
function render() {
  window.history.replaceState(null, "", `/h/${SERVER}/workspace/${WORKSPACE}`);
  document.body.innerHTML = `
    <nav>
      <div data-testid="sidebar-project-row-host:${SERVER}:/repo">
        <div data-testid="project-icon-only"><div style="background-color: rgb(1, 2, 3)"><div dir="auto" style="color: rgb(9, 9, 9)">R</div></div></div>
      </div>
      <div data-testid="sidebar-project-row-host:${SERVER}:/repo/sub">
        <div data-testid="project-icon-only"><img src="data:image/png;base64,AAAA" /><div dir="auto">S</div></div>
      </div>
      <div data-testid="sidebar-workspace-row-${SERVER}:wks_b" aria-label="beta"></div>
    </nav>
    <main data-testid="workspace-deck-entry-${SERVER}:${WORKSPACE}">
      <section data-testid="workspace-pane-left">${tab("one", true)}${tab("two", false)}<textarea id="left-input"></textarea></section>
      <section data-testid="workspace-pane-right">${tab("three", true)}<textarea id="right-input"></textarea></section>
    </main>`;
}

describe("page", () => {
  beforeEach(render);

  it("reads the route", () => {
    expect(createPage(window).route()).toEqual({ serverId: SERVER, workspaceId: WORKSPACE });
  });

  it("finds the agent in front: the open tab of the focused pane", () => {
    const page = createPage(window);
    expect(page.currentSession()).toEqual({ serverId: SERVER, agentId: "one" });
    (document.getElementById("right-input") as HTMLTextAreaElement).focus();
    expect(page.currentSession()).toEqual({ serverId: SERVER, agentId: "three" });
    (document.activeElement as HTMLElement).blur();
    // The last pane clicked stays in front once focus leaves it.
    page.notePane(document.querySelector('[data-testid="workspace-pane-right"]'));
    expect(page.currentSession()).toEqual({ serverId: SERVER, agentId: "three" });
  });

  it("sees no session outside a workspace", () => {
    window.history.replaceState(null, "", "/settings");
    expect(createPage(window).currentSession()).toBeNull();
  });

  it("clicks the tab of a session in the workspace on screen", () => {
    const page = createPage(window);
    const clicked = vi.fn();
    document.querySelector('[data-testid="workspace-tab-agent_two"]')!.addEventListener("click", clicked);
    page.open({ serverId: SERVER, agentId: "two" });
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe(`/h/${SERVER}/workspace/${WORKSPACE}`);
  });

  it("opens any other session by its deep link", () => {
    const page = createPage(window);
    const popped = vi.fn();
    window.addEventListener("popstate", popped);
    page.open({ serverId: SERVER, agentId: "elsewhere" });
    expect(window.location.pathname).toBe(`/h/${SERVER}/agent/elsewhere`);
    expect(popped).toHaveBeenCalledTimes(1);
    window.removeEventListener("popstate", popped);
  });

  it("tells a workspace's host from the route or its sidebar row", () => {
    const page = createPage(window);
    expect(page.serverOfWorkspace(WORKSPACE)).toBe(SERVER);
    expect(page.serverOfWorkspace("wks_b")).toBe(SERVER);
    expect(page.serverOfWorkspace("wks_unknown")).toBeNull();
  });

  it("reads a host saved as the only one", () => {
    localStorage.setItem("@paseo:daemon-registry", JSON.stringify([{ serverId: "srv_only" }]));
    expect(createPage(window).onlyHost()).toBe("srv_only");
    localStorage.setItem("@paseo:daemon-registry", JSON.stringify([{ serverId: "a" }, { serverId: "b" }]));
    expect(createPage(window).onlyHost()).toBeNull();
  });

  it("takes a folder's icon from the project that holds it most closely, and remembers it", () => {
    const page = createPage(window);
    expect(page.projectIcon(SERVER, "/repo/app")).toEqual({
      src: null,
      letter: "R",
      background: "rgb(1, 2, 3)",
      color: "rgb(9, 9, 9)",
    });
    expect(page.projectIcon(SERVER, "/repo/sub/pkg")?.src).toBe("data:image/png;base64,AAAA");
    expect(page.projectIcon(SERVER, "/repository")).toBeNull();
    document.querySelector("nav")!.remove();
    expect(page.projectIcon(SERVER, "/repo/app")?.letter).toBe("R");
  });
});
