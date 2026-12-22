// The team's map pool (1.4): how each map and rule went in private battles, and what to ask for or avoid when the
// maps are picked. Few matches per cell, so it leans, it does not prove. Pure (tests/ui_team_pool_test.ts).

const MIN_N = 5, MIN_GAP = 3;

/** "ask", "avoid", "even" or "none" for a map and rule. */
export function poolCell(wr) {
  const n = wr.wins + wr.losses, gap = wr.wins - wr.losses;
  if (!n) return "none";
  return n >= MIN_N && Math.abs(gap) >= MIN_GAP ? (gap > 0 ? "ask" : "avoid") : "even";
}

/** Maps to ask for and to avoid, with their rules; the widest gaps first. */
export function poolPicks(heat) {
  const side = (kind) => heat.rows.map((r) => {
    const cells = r.cells.filter((c) => poolCell(c.wr) === kind);
    return { stage: r.stageName, rules: cells.map((c) => c.rule), weight: cells.reduce((a, c) => a + Math.abs(c.wr.wins - c.wr.losses), 0) };
  }).filter((x) => x.rules.length).sort((a, b) => b.weight - a.weight).map(({ stage, rules }) => ({ stage, rules }));
  return { ask: side("ask"), avoid: side("avoid") };
}

/** How many squares a set shows: its best of, or its matches in a scrim. */
export const boLength = (format, played) => Math.max(played, Number(/^BO(\d+)$/.exec(format ?? "")?.[1] ?? 0));
