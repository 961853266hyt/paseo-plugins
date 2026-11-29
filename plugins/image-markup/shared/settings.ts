import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Where the editor toolbar sits, above or below the image. */
export const toolbarPositionSchema = z.enum(["top", "bottom"]);
export type ToolbarPosition = z.infer<typeof toolbarPositionSchema>;

export const preferences = defineSettings({
  id: "display",
  scope: "host",
  version: 1,
  schema: z.object({
    toolbarPosition: toolbarPositionSchema.default("top"),
    alwaysShowAnnotate: z.boolean().default(false),
  }),
});
