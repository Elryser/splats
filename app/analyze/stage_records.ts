// Nintendo's own win rate per stage and rule, since the start of the game (StageRecordQuery). Kept apart from
// what SPLATS measured: Nintendo gives a percentage without the number of matches, so the two cannot be merged.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { RawStageRecord } from "../collect/records.ts";

const img = (key: string | null | undefined) => (key ? `/img/${key}` : null);
export const STAGE_RECORD_RULES = ["turf", "zones", "tower", "rainmaker", "clams"] as const;

export function stageRecordsPayload(repo: Repo, accountId: string, loc: Localizer) {
  let stored: { at: string | null; records: RawStageRecord[] } = { at: null, records: [] };
  try {
    const v = JSON.parse(repo.getMeta(`stageRecords:${accountId}`) ?? "null");
    if (v && Array.isArray(v.records)) stored = { at: typeof v.at === "string" ? v.at : null, records: v.records };
  } catch { /* corrupt: empty */ }
  const rows = stored.records.map((r) => ({
    id: r.id,
    name: loc.name("stage", r.id, r.name),
    img: img(r.img) ?? loc.img("stage", r.id),
    lastPlayed: r.lastPlayed,
    rates: r.rates,
  }));
  const rules = STAGE_RECORD_RULES.filter((rule) => rows.some((r) => typeof r.rates[rule] === "number"));
  const avg = (r: (typeof rows)[number]) => {
    const xs = rules.map((rule) => r.rates[rule]).filter((v): v is number => typeof v === "number");
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : -1;
  };
  rows.sort((a, b) => avg(b) - avg(a) || a.name.localeCompare(b.name));
  return { at: stored.at, rules, rows };
}
