// Stop-loss: tells the player to stop when the current session goes wrong (spec §4.2 screen 3).
import type { Session } from "../analyze/sessions.ts";
import type { StopLoss } from "../app.ts";
import type { AppLang } from "../lang.ts";
import { msg, ruleName } from "./messages.ts";

export type Alert = { key: string; title: string; body: string };

export function stopLossAlerts(s: Session, rules: StopLoss, lang: AppLang): Alert[] {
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
  return out;
}
