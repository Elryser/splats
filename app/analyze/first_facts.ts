// The first evening (1.9.4): SplatNet's last matches have just come in, too few for any verdict. Three things one can simply count,
// and that Nintendo does not say.
import type { MatchRow, Rule } from "../types.ts";
import type { TeamRow } from "./performance.ts";
import { winRate } from "./stats.ts";

export type FirstFact =
  | { kind: "deaths"; weaponId: string; weaponName: string; mine: number; theirs: number; n: number; others: number }
  | { kind: "mode"; rule: Rule; wins: number; losses: number; most: Rule | null }
  | { kind: "again"; name: string; n: number; lost: number }
  | { kind: "streak"; n: number }
  | { kind: "ko"; n: number; wins: number };

const MIN = 10, MODE_MIN = 8, SHOWN = 3;
const mean = (l: number[]) => Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10;
const most = <K>(l: K[]) => [...l.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<K, number>())].sort((a, b) => b[1] - a[1])[0] ?? null;

export function firstFacts(all: MatchRow[], team: TeamRow[]): FirstFact[] {
  const rows = all.filter((m) => m.outcome === "win" || m.outcome === "loss"), out: FirstFact[] = [];
  // Turf War is another game for the deaths: ranked matches only.
  const ranked = team.filter((r) => r.deaths != null && r.mode !== "turf" && r.mode !== "fest"), mine = ranked.filter((r) => r.isSelf), top = most(mine.map((r) => r.weaponId));
  if (top) {
    const me = mine.filter((r) => r.weaponId === top[0]), them = ranked.filter((r) => !r.isSelf && r.weaponId === top[0]);
    if (me.length >= MIN && them.length >= MIN) {
      out.push({ kind: "deaths", weaponId: top[0], weaponName: me[0].weaponName, mine: mean(me.map((r) => r.deaths!)), theirs: mean(them.map((r) => r.deaths!)), n: me.length, others: them.length });
    }
  }
  const rules = [...new Set(rows.map((m) => m.rule))].map((rule) => ({ rule, wr: winRate(rows.filter((m) => m.rule === rule)) }));
  const best = rules.filter((r) => r.wr.n >= MODE_MIN && r.wr.rate! > 0.5).sort((a, b) => b.wr.rate! - a.wr.rate!)[0], played = [...rules].sort((a, b) => b.wr.n - a.wr.n)[0];
  if (best && rules.length > 1) out.push({ kind: "mode", rule: best.rule, wins: best.wr.wins, losses: best.wr.losses, most: played.rule === best.rule ? null : played.rule });
  const foes = team.filter((r) => r.team !== "mine" && r.uid), again = most(foes.map((r) => r.uid!));
  if (again && again[1] > 1) {
    const met = foes.filter((r) => r.uid === again[0]);
    out.push({ kind: "again", name: met.at(-1)!.name, n: met.length, lost: met.filter((r) => r.outcome === "loss").length });
  }
  let run = 0, longest = 0;
  for (const m of rows) longest = Math.max(longest, run = m.outcome === "win" ? run + 1 : 0);
  if (longest >= 4) out.push({ kind: "streak", n: longest });
  const ko = rows.filter((m) => m.knockout === "win").length;
  if (ko >= 2) out.push({ kind: "ko", n: ko, wins: rows.filter((m) => m.outcome === "win").length });
  return out.slice(0, SHOWN);
}
