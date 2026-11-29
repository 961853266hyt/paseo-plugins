import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { toolbarPositionSchema } from "./settings";

/** Reads the saved toolbar position so the editor can open with it before any React UI mounts. */
export const toolbarPositionRpc = defineRpc({
  name: "image-markup.toolbar-position.get",
  input: z.object({}).strict(),
  output: z.object({ position: toolbarPositionSchema }),
});
