// Notification when an XP goal is reached (spec 4 bis: the bell also carries "objectif").
import type { AppLang } from "../lang.ts";
import { msg, ruleName } from "./messages.ts";
import type { Alert } from "./stoploss.ts";

export function goalAlerts(rules: Record<string, { goal: number | null; current: number | null }>, lang: AppLang): Alert[] {
  return Object.entries(rules)
    .filter(([, r]) => r.goal != null && r.current != null && r.current >= r.goal)
    .map(([rule, r]) => ({
      key: `goal:${rule}:${r.goal}`,
      title: msg(lang, "goalTitle", { xp: r.goal!, rule: ruleName(lang, rule) }),
      body: msg(lang, "goalBody", { xp: Math.round(r.current! * 10) / 10 }),
    }));
}
