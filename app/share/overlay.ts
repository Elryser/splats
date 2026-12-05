// What the OBS overlay shows: the session in progress, the X Power of the rule on rotation, the last match.
import type { App } from "../app.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { sessionsOf } from "../coach/coach_api.ts";
import { buildOverview } from "../analyze/overview.ts";
import type { Rule } from "../types.ts";

export function overlayPayload(app: App, accountId: string, loc: Localizer, xRule: Rule | null, now = new Date()) {
  const [s] = sessionsOf(app, accountId, now).sessions;
  const session = s?.current ? { wins: s.wins, losses: s.losses, streak: s.streak, xp: s.xp } : { wins: 0, losses: 0, streak: 0, xp: {} };
  const ov = buildOverview(app.repo, { accountId }, now);
  const rule = xRule ?? "zones";
  const r = ov.rules.find((x) => x.rule === rule);
  const last = ov.lastMatches[0];
  return {
    name: app.repo.getAccount(accountId)?.name ?? "",
    session,
    xp: r ? { rule, value: r.xp, session: session.xp[rule] ?? 0 } : null,
    last: last
      ? {
        outcome: last.outcome,
        mode: last.mode,
        rule: last.rule,
        stageName: loc.name("stage", last.stageId, last.stageName),
        weaponName: loc.name("weapon", last.weaponId, last.weaponName),
        weaponImg: loc.img("weapon", last.weaponId),
        kills: last.kills,
        assists: last.assists,
        deaths: last.deaths,
        playedAt: last.playedAt,
      }
      : null,
  };
}
