// The map cards of Maps & modes (1.4): your maps, the ones to work on and those not played enough, each judged on
// all its matches against what its own rules usually give you. Pure, so it is tested (tests/ui_map_cards_test.ts).
import { REL_MIN, sumWr } from "./reliability.js";

/** Your win % per rule over all the maps: what each vial, and each map, is compared with. */
export const ruleRefs = (heat) =>
  Object.fromEntries(heat.rules.map((r) => [r, sumWr(heat.rows.map((row) => row.cells.find((c) => c.rule === r)?.wr)).rate]));

/**
 * { refs, good, work, few }. A map is { id, name, img, n, wr, ref, cells }; ref is the win % its mix of rules usually gives.
 */
export function mapCards(heat) {
  const refs = ruleRefs(heat);
  const maps = heat.rows.map((row) => {
    const wr = sumWr(row.cells.map((c) => c.wr));
    const usual = row.cells.reduce((a, c) => a + (c.wr.n ? c.wr.n * refs[c.rule] : 0), 0);
    return { id: row.stageId, name: row.stageName, img: row.stageImg, n: wr.n, wr, ref: wr.n ? usual / wr.n : null, cells: row.cells };
  });
  const weight = (m) => Math.abs(m.wr.rate - m.ref) * m.n;
  const heavy = (a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name);
  const judged = maps.filter((m) => m.n >= REL_MIN);
  return {
    refs,
    good: judged.filter((m) => m.wr.rate >= m.ref).sort(heavy),
    work: judged.filter((m) => m.wr.rate < m.ref).sort(heavy),
    few: maps.filter((m) => m.n > 0 && m.n < REL_MIN).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
  };
}
