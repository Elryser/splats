// Rotation alerts (the concept's planner): warn when a rotation the player chose starts, with their win % on its maps.
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Rule } from "../types.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";
import { modeName, msg, ruleName } from "./messages.ts";

const WINDOW_MS = 10 * 60_000;

export function dueRotationAlerts(
  slots: RotationSlot[],
  wanted: string[],
  now: Date,
  winRate: (stageId: string, rule: Rule) => { n: number; rate: number | null },
  lang: AppLang,
): Alert[] {
  const t = now.getTime();
  return slots
    .filter((s) => wanted.includes(`${s.mode}:${s.rule}`))
    .filter((s) => Date.parse(s.start) <= t && t < Date.parse(s.start) + WINDOW_MS)
    .map((s) => {
      const stages = s.stages.map((st) => {
        const w = winRate(st.id, s.rule);
        return w.n && w.rate != null ? `${st.name} ${Math.round(w.rate * 100)} %` : st.name;
      }).join(" · ");
      return {
        key: `rotation:${s.mode}:${s.rule}:${s.start}`,
        title: msg(lang, "rotationTitle", { mode: modeName(lang, s.mode), rule: ruleName(lang, s.rule) }),
        body: msg(lang, "rotationBody", { stages }),
      };
    });
}
