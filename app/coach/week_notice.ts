// The week in one notification (1.9.1): Sunday at 20:00, after the session when one is being played, or at the next
// start within three days when the PC was off. Never for a week that ended before SPLATS had this.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";
import { dict, fill } from "../i18n_server.ts";
import { buildPeriod, weekStart } from "../analyze/weekly.ts";
import { buildSessions } from "../analyze/sessions.ts";
import { weekDone } from "./challenges.ts";

const HOUR = 20, LATE_MS = 3 * 86_400_000, MIN_MATCHES = 3;
const metaKey = (acc: string) => `sunday:${acc}`;

/** The last Sunday at 20:00 that has passed. */
export function lastSunday(now: Date): Date {
  const m = weekStart(now), due = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6, HOUR);
  return due <= now ? due : new Date(m.getFullYear(), m.getMonth(), m.getDate() - 1, HOUR);
}

export function weekNotice(repo: Repo, acc: string, gapMin: number, lang: AppLang, loc: Pick<Localizer, "name">, now = new Date()): Alert | null {
  const seen = Date.parse(repo.getMeta(metaKey(acc)) ?? ""), due = lastSunday(now), done = () => repo.setMeta(metaKey(acc), now.toISOString());
  if (!Number.isFinite(seen)) {
    done();
    return null;
  }
  if (seen >= due.getTime()) return null;
  if (now.getTime() - due.getTime() > LATE_MS) {
    done();
    return null;
  }
  const rows = repo.allMatches({ accountId: acc });
  if (buildSessions(rows, gapMin, now)[0]?.current) return null; // asked again in a minute
  done();
  const w = buildPeriod(rows, gapMin, due, "week", 0, new Map());
  if (w.wr.n < MIN_MATCHES) return null;
  const d = dict(lang), t = (d as unknown as { sunday: Record<string, string> }).sunday, num = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toLocaleString(lang)}`;
  const xp = [...w.xp].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0], best = w.maps.best[0], defis = weekDone(repo, acc, weekStart(due));
  const delta = xp ? Math.round(xp.delta) : 0;
  return {
    key: `week:${due.toISOString().slice(0, 10)}`,
    title: t.title,
    body: [
      delta ? fill(t.xp, { n: num(delta), rule: d.rules[xp!.rule] }) : null, fill(t.record, { w: w.wr.wins, l: w.wr.losses }), defis ? fill(t.defis, { a: defis.done }) : null,
      best ? fill(t.map, { name: loc.name("stage", best.stageId, best.stageName) }) : null,
    ].filter(Boolean).join(" "),
  };
}
