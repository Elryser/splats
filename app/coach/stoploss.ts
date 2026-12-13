// Stop-loss: tells the player to stop when the current session goes wrong (spec §4.2 screen 3).
import type { Session } from "../analyze/sessions.ts";
import type { StopLoss } from "../app.ts";
import type { AppLang } from "../lang.ts";
import type { FormStat } from "../analyze/form.ts";
import { heldMsg, msg, ruleName } from "./messages.ts";

/** `sound`: "loss" plays the stop-loss sound with it (1.3.3). */
export type Alert = { key: string; title: string; body: string; sound?: "loss" };

/**
 * formLow: latest matches in a row under the usual level; held: the stat still at the usual level meanwhile;
 * ideal: the ideal session length in matches.
 */
export type StopLossContext = {
  formLow?: number;
  held?: FormStat | null;
  ideal?: number | null;
  /** 1.3.15: your win % after a loss when you requeue at once and after a break (when the break helps). */
  pause?: { direct: number; pause: number; nDirect: number; nPause: number } | null;
};

export function stopLossAlerts(s: Session, rules: StopLoss, lang: AppLang, ctx: StopLossContext = {}): Alert[] {
  if (!s.current) return [];
  const body = msg(lang, "body", { w: s.wins, l: s.losses });
  const out: Alert[] = [];
  if (rules.lossStreakOn && s.streak <= -rules.lossStreak) {
    // One per losing streak (keyed by the match it starts at): a new streak later in the session is told again.
    const p = ctx.pause;
    const told = p ? `${body} ${msg(lang, "pauseBody", { pause: Math.round(p.pause * 100), direct: Math.round(p.direct * 100) })}` : body;
    out.push({ key: `stoploss:${s.id}:streak:${s.keys.length + s.streak}`, title: msg(lang, "streakTitle", { n: -s.streak }), body: told, sound: "loss" });
  }
  if (rules.xpDropOn) {
    for (const [rule, xp] of Object.entries(s.xp)) {
      if (xp != null && xp <= -rules.xpDrop) {
        out.push({
          key: `stoploss:${s.id}:xp:${rule}`,
          title: msg(lang, "xpTitle", { n: Math.round(-xp), rule: ruleName(lang, rule) }),
          body,
        });
      }
    }
  }
  if (rules.formOn && (ctx.formLow ?? 0) >= rules.formStreak) {
    const body = ctx.held ? `${msg(lang, "formBody")} ${heldMsg(lang, ctx.held)}` : msg(lang, "formBody");
    out.push({ key: `stoploss:${s.id}:form`, title: msg(lang, "formTitle", { n: ctx.formLow! }), body });
  }
  if (rules.idealOn && ctx.ideal != null && s.keys.length > ctx.ideal) {
    out.push({ key: `stoploss:${s.id}:ideal`, title: msg(lang, "idealTitle", { n: ctx.ideal }), body: msg(lang, "idealBody") });
  }
  return out;
}
