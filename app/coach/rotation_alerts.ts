// Rotation alerts (the concept's planner): warn when a rotation the player chose starts, with their win % on its maps.
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Rule } from "../types.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";
import { modeName, msg, ruleName } from "./messages.ts";
import { put } from "../analyze/group.ts";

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

/** Your best stages per rule: 10 matches or more and 8 points above your win % on that rule, best first (2 at most). */
export function bestStages(rec: Map<string, { w: number; l: number }>, min = 10, margin = 0.08): Map<string, { stageId: string; rate: number }[]> {
  const byRule = new Map<string, { stageId: string; w: number; l: number }[]>();
  for (const [k, v] of rec) {
    const [stageId, rule] = k.split("|");
    put(byRule, rule, { stageId, ...v });
  }
  const out = new Map<string, { stageId: string; rate: number }[]>();
  for (const [rule, list] of byRule) {
    const w = list.reduce((a, x) => a + x.w, 0), n = list.reduce((a, x) => a + x.w + x.l, 0);
    if (!n) continue;
    const overall = w / n;
    const best = list.filter((x) => x.w + x.l >= min && x.w / (x.w + x.l) >= overall + margin)
      .map((x) => ({ stageId: x.stageId, rate: x.w / (x.w + x.l) })).sort((a, b) => b.rate - a.rate).slice(0, 2);
    if (best.length) out.set(rule, best);
  }
  return out;
}

const BEST_MODES = new Set(["x", "anarchy_series", "anarchy_open"]);

/** A ranked rotation (X, Series, Open) that starts with one of your best maps for its rule; skips wanted ones. */
export function bestMapAlerts(
  slots: RotationSlot[],
  best: Map<string, { stageId: string; rate: number }[]>,
  now: Date,
  lang: AppLang,
  wanted: string[],
): Alert[] {
  const t = now.getTime();
  return slots
    .filter((s) => BEST_MODES.has(s.mode) && !wanted.includes(`${s.mode}:${s.rule}`))
    .filter((s) => Date.parse(s.start) <= t && t < Date.parse(s.start) + WINDOW_MS)
    .flatMap((s) => {
      const mine = best.get(s.rule) ?? [];
      const hits = s.stages.map((st) => ({ st, b: mine.find((x) => x.stageId === st.id) })).filter((x) => x.b);
      if (!hits.length) return [];
      return [{
        key: `bestmaps:${s.mode}:${s.rule}:${s.start}`,
        title: msg(lang, "bestMapsTitle", { mode: modeName(lang, s.mode), rule: ruleName(lang, s.rule) }),
        body: msg(lang, "rotationBody", { stages: hits.map((x) => `${x.st.name} ${Math.round(x.b!.rate * 100)} %`).join(" · ") }),
      }];
    });
}
