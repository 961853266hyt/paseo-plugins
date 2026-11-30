import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const preferences = defineSettings({
  id: "display",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Clicking a chat image opens the editor instead of the image viewer. */
    directAnnotate: z.boolean().default(false),
  }),
});
