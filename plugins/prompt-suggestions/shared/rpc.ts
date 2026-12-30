import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const lastRunSchema = z.object({ at: z.number(), summary: z.string() });
export type LastRun = z.infer<typeof lastRunSchema>;

export const generateRpc = defineRpc({
  name: "suggestion.generate",
  input: z.object({ agentId: z.string() }),
  output: z.object({ status: z.enum(["suggested", "none"]), reason: z.string().optional() }),
});

/** Whether the agent's composer holds text: while it does, nothing is predicted for it. */
export const draftRpc = defineRpc({
  name: "suggestion.draft",
  input: z.object({ agentId: z.string(), drafting: z.boolean() }),
  output: z.object({}),
});

export const statusRpc = defineRpc({
  name: "suggestion.status",
  input: z.object({}),
  output: z.object({ lastRun: lastRunSchema.nullable() }),
});
