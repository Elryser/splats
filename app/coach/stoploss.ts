// Stop-loss: tells the player to stop when the current session goes wrong (spec §4.2 screen 3).
import type { Session } from "../analyze/sessions.ts";
import type { StopLoss } from "../app.ts";
import type { AppLang } from "../lang.ts";
import type { FormStat } from "../analyze/form.ts";
import { heldMsg, msg, ruleName } from "./messages.ts";

export type Alert = { key: string; title: string; body: string };

/**
 * formLow: latest matches in a row under the usual level; held: the stat still at the usual level meanwhile;
 * ideal: the ideal session length in matches.
 */
export type StopLossContext = { formLow?: number; held?: FormStat | null; ideal?: number | null };

export function stopLossAlerts(s: Session, rules: StopLoss, lang: AppLang, ctx: StopLossContext = {}): Alert[] {
  if (!s.current) return [];
  const body = msg(lang, "body", { w: s.wins, l: s.losses });
  const out: Alert[] = [];
  if (rules.lossStreakOn && s.streak <= -rules.lossStreak) {
    out.push({ key: `stoploss:${s.id}:streak`, title: msg(lang, "streakTitle", { n: -s.streak }), body });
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
