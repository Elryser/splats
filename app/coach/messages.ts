// Notification texts, in the app language, from the interface dictionaries.
import type { AppLang } from "../lang.ts";
import { dict, fill } from "../i18n_server.ts";

type Key = keyof ReturnType<typeof dict>["server"]["notify"] | "rotationBody";

export function msg(lang: AppLang, key: Key, vars: Record<string, string | number> = {}): string {
  if (key === "rotationBody") return String(vars.stages ?? "");
  return fill(dict(lang).server.notify[key], vars);
}

export function ruleName(lang: AppLang, rule: string): string {
  return (dict(lang).rules as Record<string, string>)[rule] ?? rule;
}

export function modeName(lang: AppLang, mode: string): string {
  return (dict(lang).modes as Record<string, string>)[mode] ?? mode;
}
