// Getting ready for a set (1.5): what to take, what to leave, and the sheet to keep for the match. Your own record on
// a map comes first, what happened against this opponent second. Pure (tests/ui_set_prep_test.ts).
import { poolCell } from "./team_pool.js";

const RULES = ["zones", "tower", "rainmaker", "clams"];

/** "take", "leave" or "free". Your record and this opponent's say the opposite: nothing is advised. */
export function prepVerdict({ wr, vs }) {
  const own = poolCell(wr), gap = vs.wins - vs.losses;
  const them = Math.abs(gap) >= 2 ? (gap > 0 ? "ask" : "avoid") : null;
  const mine = own === "ask" || own === "avoid" ? own : null;
  if (mine && them && mine !== them) return "free";
  return { ask: "take", avoid: "leave" }[mine ?? them] ?? "free";
}

/** How much a map leans, few matches weighing little: your win % pulled towards the average, then this opponent. */
export function prepWeight({ wr, vs }, avg) {
  const base = avg ?? 0.5, met = vs.wins + vs.losses;
  return (wr.wins + 4 * base) / (wr.wins + wr.losses + 4) - base + (met ? (0.15 * (vs.wins - vs.losses)) / (met + 1) : 0);
}

const ORDER = { take: 0, free: 1, leave: 2 };

/** The maps rule by rule, the ones to take first. */
export function prepColumns(cells, avg) {
  return RULES.map((rule) => ({
    rule,
    cells: cells.filter((c) => c.rule === rule).map((c) => ({ ...c, verdict: prepVerdict(c), weight: prepWeight(c, avg) }))
      .sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict] || b.weight - a.weight),
  })).filter((c) => c.cells.length);
}

/**
 * The sheet: the best map to ask for, the next one, the one to refuse, and the weapon they play most.
 * @param {{ matches: number, weapons: { n: number, weaponName?: string }[] } | null} [opponent]
 */
export function prepSheet(cells, avg, opponent) {
  const all = prepColumns(cells, avg).flatMap((c) => c.cells).sort((a, b) => b.weight - a.weight);
  const take = all.filter((c) => c.verdict === "take"), leave = all.filter((c) => c.verdict === "leave").reverse();
  const top = opponent?.weapons?.[0];
  return [
    take[0] && { kind: "ask", cell: take[0] },
    take[1] && { kind: "next", cell: take[1] },
    leave[0] && { kind: "avoid", cell: leave[0] },
    top && opponent.matches >= 3 && top.n * 2 >= opponent.matches && { kind: "weapon", weapon: top, n: top.n, of: opponent.matches },
  ].filter(Boolean);
}
