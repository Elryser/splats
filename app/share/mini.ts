// The small window that stays above the others (1.9.4): the rotation of the mode being played, the session, the last match.
import type { App } from "../app.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { sessionsOf } from "../coach/coach_api.ts";

const SHOWN = 10;

export function miniPayload(app: App, accountId: string, loc: Localizer, now = new Date()) {
  const { sessions, rows } = sessionsOf(app, accountId, now), s = sessions[0] ?? null, keys = new Set(s?.keys);
  const played = rows.filter((r) => keys.has(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt)), last = played.at(-1) ?? null;
  const slots = app.schedules.current(now), slot = slots.find((x) => x.mode === last?.mode) ?? slots.find((x) => x.mode === "x") ?? slots[0] ?? null;
  const moves = s ? Object.values(s.xp) : [];
  return {
    /** A session is going on; if not, the numbers are those of the last one. */
    live: s?.current ?? false,
    session: s
      ? { id: s.id, wins: s.wins, losses: s.losses, xp: moves.length ? moves.reduce((a, b) => a + b, 0) : null, results: played.slice(-SHOWN).map((r) => r.outcome) }
      : null,
    slot: slot ? { mode: slot.mode, rule: slot.rule, end: slot.end, stages: slot.stages.map((x) => loc.name("stage", x.id, x.name)) } : null,
    last: last
      ? {
        key: last.key, outcome: last.outcome, kills: last.kills, assists: last.assists, deaths: last.deaths, mode: last.mode, rule: last.rule,
        stageName: loc.name("stage", last.stageId, last.stageName),
      }
      : null,
  };
}
