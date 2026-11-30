import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Reads the saved preferences, so the page code can use them outside any React screen. */
export const preferencesRpc = defineRpc({
  name: "image-markup.preferences.get",
  input: z.object({}).strict(),
  output: z.object({ directAnnotate: z.boolean() }),
});
