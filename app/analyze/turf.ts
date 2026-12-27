// Turf War (1.9.4): the share of the ground, as the game gives it at the end. The two teams' shares do not add up to 100 %:
// what nobody inked is in neither.
type Turf = { key: string; outcome: string; myPaintRatio: number | null; theirPaintRatio: number | null };
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
const mean = (l: number[]) => l.length ? r4(l.reduce((a, b) => a + b, 0) / l.length) : null;

export type TurfShare = {
  n: number;
  avg: number;
  /** The average in the matches won, and in the matches lost. */
  wins: number | null;
  losses: number | null;
  best: { key: string; share: number };
  /** The narrowest win: its gap. */
  closest: { key: string; gap: number } | null;
};

export function turfShare(rows: Turf[]): TurfShare | null {
  const l = rows.filter((m) => (m.outcome === "win" || m.outcome === "loss") && m.myPaintRatio != null);
  if (!l.length) return null;
  const of = (o: string) => mean(l.filter((m) => m.outcome === o).map((m) => m.myPaintRatio!));
  const best = l.reduce((a, b) => b.myPaintRatio! > a.myPaintRatio! ? b : a);
  const tight = l.filter((m) => m.outcome === "win" && m.theirPaintRatio != null).map((m) => ({ key: m.key, gap: r4(m.myPaintRatio! - m.theirPaintRatio!) })).filter((x) => x.gap > 0)
    .sort((a, b) => a.gap - b.gap)[0] ?? null;
  return { n: l.length, avg: mean(l.map((m) => m.myPaintRatio!))!, wins: of("win"), losses: of("loss"), best: { key: best.key, share: best.myPaintRatio! }, closest: tight };
}
