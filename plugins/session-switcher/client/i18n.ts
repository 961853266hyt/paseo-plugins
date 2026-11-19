import { defineTranslations, type PluginClientContext, type PluginText, type PluginTranslations } from "@getpaseo/plugin/client";
import en from "./locales/en.json";
import zhCN from "./locales/zh-CN.json";

type Resource = typeof en;
export type TextKey = Parameters<PluginTranslations<Resource>["message"]>[0];

export const messages = defineTranslations({ resources: { en, "zh-CN": zhCN } });

/** A label Paseo renders, such as a Command Center title. It follows the app's language. */
export function label(key: TextKey): PluginText {
  return messages.message(key);
}

/** Text for the plugin's own DOM, in the app's language at the moment it is built. */
export function textNow(client: PluginClientContext, key: TextKey): string {
  return client.i18n.t(messages, key);
}
