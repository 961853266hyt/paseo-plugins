import { describe, expect, it } from "vitest";
import { applyUpdate, toAgentInfo } from "../client/hosts";
import { compactAgo, statusBucket } from "../client/model";

const agent = (overrides: Record<string, unknown> = {}) => ({
  id: "a1",
  cwd: "/repo/app",
  workspaceId: "w1",
  title: "Fix login",
  status: "idle",
  updatedAt: "2026-11-16T10:00:00.000Z",
  lastUserMessageAt: "2026-11-16T09:00:00.000Z",
  pendingPermissions: [],
  ...overrides,
});

describe("agents", () => {
  it("reads what a row shows from an agent and its project", () => {
    expect(toAgentInfo({ agent: agent(), project: { projectName: "app", workspaceName: "main" } })).toEqual({
      agentId: "a1",
      title: "Fix login",
      workspaceId: "w1",
      workspaceName: "main",
      projectName: "app",
      cwd: "/repo/app",
      status: "done",
      lastActivityAt: Date.parse("2026-11-16T10:00:00.000Z"),
    });
  });

  it("leaves out archived, helper and background agents", () => {
    expect(toAgentInfo({ agent: agent({ archivedAt: "2026-11-16T10:00:00.000Z" }) })).toBeNull();
    expect(toAgentInfo({ agent: agent({ internal: true }) })).toBeNull();
    expect(toAgentInfo({ agent: agent({ background: true }) })).toBeNull();
  });

  it("keeps the project names an update leaves out, and drops removed agents", () => {
    const first = applyUpdate(new Map(), { kind: "upsert", agent: agent(), project: { projectName: "app", workspaceName: "main" } });
    const renamed = applyUpdate(first, { kind: "upsert", agent: agent({ title: "Fix logout" }) });
    expect(renamed.get("a1")).toMatchObject({ title: "Fix logout", projectName: "app", workspaceName: "main" });
    expect(applyUpdate(renamed, { kind: "remove", agentId: "a1" }).size).toBe(0);
    expect(applyUpdate(renamed, { kind: "upsert", agent: agent({ archivedAt: "x" }) }).size).toBe(0);
  });

  it("puts each agent in the sidebar's status bucket", () => {
    expect(statusBucket(agent({ pendingPermissions: [{}] }))).toBe("needs_input");
    expect(statusBucket(agent({ status: "error" }))).toBe("failed");
    expect(statusBucket(agent({ activeTurn: { turnId: "t" } }))).toBe("running");
    expect(statusBucket(agent({ requiresAttention: true }))).toBe("attention");
    expect(statusBucket(agent())).toBe("done");
  });

  it("formats times as the sidebar does", () => {
    const now = Date.parse("2026-11-16T12:00:00");
    expect(compactAgo(now - 30_000, now)).toBe("now");
    expect(compactAgo(now - 5 * 60_000, now)).toBe("5m");
    expect(compactAgo(now - 3 * 3_600_000, now)).toBe("3h");
    expect(compactAgo(now - 2 * 86_400_000, now)).toBe("2d");
    expect(compactAgo(Date.parse("2026-11-02T12:00:00"), now)).toBe("Nov 2");
  });
});
