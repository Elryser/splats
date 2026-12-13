// "Why this match" (1.3.15): a mark out of 10 and the few facts that explain the match, each against your usual
// with the same weapon on the same rule, at equal duration. Objective play is not measured: SplatNet gives none.
import type { MatchRow, NormalizedMatch, Outcome } from "../types.ts";

export type StoryStat = "ka" | "deaths" | "specials" | "paint";
export type StoryLine =
  | { kind: "you"; stat: StoryStat; value: number; usual: number; good: boolean }
  | { kind: "team"; stat: "deaths" | "ka"; mine: number; theirs: number; good: boolean }
  | { kind: "crowns"; against: number; with: number }
  | { kind: "disconnected"; n: number };

export type Story = {
  /** The match's form score out of 10 (5 = your usual), null when the weapon has too few matches. */
  grade: number | null;
  /** carried: a win with your stats under your usual; unlucky: a loss with them above it. */
  verdict: "carried" | "unlucky" | null;
  finish: { outcome: Outcome; ko: "win" | "loss" | null; atSec: number; my: number | null; their: number | null };
  lines: StoryLine[];
  /** What you were compared with: that many matches with the weapon, on this rule or on every rule. */
  base: { n: number; sameRule: boolean } | null;
};

/** Matches with the weapon needed to compare (on the rule; otherwise on every rule). */
export const STORY_MIN = 10;
/** How far from your usual a stat must be (in standard deviations of your own matches) to be told. */
const NOTABLE = 0.75;
const TEAM_DEATHS = 4, TEAM_KA = 6;

type Rates = Record<StoryStat, number>;
const STATS: StoryStat[] = ["ka", "deaths", "specials", "paint"];

function counts(k: number | null, a: number | null, d: number | null, sp: number | null, paint: number): Rates | null {
  if (k == null || d == null) return null;
  return { ka: k + (a ?? 0), deaths: d, specials: sp ?? 0, paint };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[], m: number) => Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1));
const round1 = (x: number) => Math.round(x * 10) / 10;

export function matchStory(m: NormalizedMatch, history: MatchRow[], score: number | null): Story {
  const me = m.players.find((p) => p.isSelf);
  const lines: StoryLine[] = [];
  let base: Story["base"] = null;
  const mine = me ? counts(me.kills, me.assists, me.deaths, me.specials, me.paint) : null;
  if (me && mine && m.durationSec >= 60 && m.outcome !== "excluded") {
    const usable = history.filter((r) =>
      r.key !== m.key && r.outcome !== "excluded" && r.durationSec >= 60 && r.kills != null && r.deaths != null && r.weaponId === me.weaponId
    );
    const sameRule = usable.filter((r) => r.rule === m.rule);
    const ref = sameRule.length >= STORY_MIN ? sameRule : usable.length >= STORY_MIN ? usable : null;
    if (ref) {
      base = { n: ref.length, sameRule: ref === sameRule };
      const min = m.durationSec / 60;
      const told = STATS.map((stat) => {
        const xs = ref.map((r) => counts(r.kills, r.assists, r.deaths, r.specials, r.paint)![stat] / (r.durationSec / 60));
        const mu = mean(xs), s = Math.max(sd(xs, mu), Math.abs(mu) * 0.05, 1e-6);
        const z = (mine[stat] / min - mu) / s;
        const usual = mu * min;
        return { stat, z, value: mine[stat], usual: stat === "paint" ? Math.round(usual) : round1(usual) };
      }).filter((x) => Math.abs(x.z) >= NOTABLE).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 2);
      for (const x of told) {
        lines.push({ kind: "you", stat: x.stat, value: x.value, usual: x.usual, good: x.stat === "deaths" ? x.z < 0 : x.z > 0 });
      }
    }
  }
  // The two teams (Tricolor left out): deaths first, else eliminations and assists, when the gap is clear.
  if (m.rule !== "tricolor") {
    const sum = (team: string, f: (p: (typeof m.players)[number]) => number | null) =>
      m.players.filter((p) => p.team === team).reduce((a, p) => a + (f(p) ?? 0), 0);
    const deaths = [sum("mine", (p) => p.deaths), sum("other1", (p) => p.deaths)];
    const ka = [sum("mine", (p) => (p.kills == null ? null : p.kills + (p.assists ?? 0))), sum("other1", (p) => (p.kills == null ? null : p.kills + (p.assists ?? 0)))];
    if (Math.abs(deaths[0] - deaths[1]) >= TEAM_DEATHS) {
      lines.push({ kind: "team", stat: "deaths", mine: deaths[0], theirs: deaths[1], good: deaths[0] < deaths[1] });
    } else if (Math.abs(ka[0] - ka[1]) >= TEAM_KA) {
      lines.push({ kind: "team", stat: "ka", mine: ka[0], theirs: ka[1], good: ka[0] > ka[1] });
    }
  }
  const crowned = m.players.filter((p) => p.crown && !p.isSelf);
  if (crowned.length) {
    lines.push({ kind: "crowns", against: crowned.filter((p) => p.team !== "mine").length, with: crowned.filter((p) => p.team === "mine").length });
  }
  const gone = m.players.filter((p) => p.kills == null).length;
  if (gone) lines.push({ kind: "disconnected", n: gone });
  const verdict = score == null ? null : m.outcome === "win" && score < 40 ? "carried" : m.outcome === "loss" && score >= 60 ? "unlucky" : null;
  return {
    grade: score == null ? null : Math.round(score) / 10,
    verdict,
    finish: { outcome: m.outcome, ko: m.knockout, atSec: m.durationSec, my: m.myScore, their: m.theirScore },
    lines,
    base,
  };
}
