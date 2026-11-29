import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { toolbarPositionSchema } from "./settings";

/** Reads the saved editor preferences so the plugin can apply them before any React UI mounts. */
export const preferencesRpc = defineRpc({
  name: "image-markup.preferences.get",
  input: z.object({}).strict(),
  output: z.object({
    position: toolbarPositionSchema,
    alwaysShow: z.boolean(),
  }),
});
