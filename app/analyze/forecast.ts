// The forecast (1.9.1): before a session, how many of its first ten matches SPLATS expects you to win; after it, who was
// right. Each session is judged with what was known before it, so the score against SPLATS goes back to your first matches.
// Pure.
import type { MatchRow, Mode, Rule } from "../types.ts";
import { buildSessions } from "./sessions.ts";

/** A session is judged on its first matches; under MIN of them, nobody wins. */
export const FORECAST_OF = 10, FORECAST_MIN = 5;
/** Matches needed before SPLATS says anything. */
export const FORECAST_ROWS = 60;
export type ForecastContext = { group: "x" | "anarchy" | "turf"; rule: Rule; weaponId: string };
export type Judged = { id: string; at: string; n: number; wins: number; call: number; who: "you" | "splats" | "even" };

/** How fast old matches fade (matches until they weigh half), and whether the mode, the rule and the weapon count. */
const MODELS = [30, 100, 300].flatMap((half) => [{ half, ctx: false }, { half, ctx: true }]);
const FIRST = 3; // 100 matches, with the context: used until past sessions say which one is best
const LEARN = 10, K = 20, K_CTX = 40;
const groupOf = (m: Mode): ForecastContext["group"] => (m === "x" ? "x" : m === "anarchy_open" || m === "anarchy_series" ? "anarchy" : "turf");
const contextOf = (r: MatchRow): ForecastContext => ({ group: groupOf(r.mode), rule: r.rule, weaponId: r.weaponId });
const keysOf = (c: ForecastContext) => [`${c.group}|${c.rule}`, c.weaponId];

/** Wins and matches that fade with every match played since. */
class Fading {
  private all = { w: 0, n: 0, i: 0 };
  private by = new Map<string, { w: number; n: number; i: number }>();
  constructor(private half: number) {}
  private at(x: { w: number; n: number; i: number }, i: number) {
    const f = Math.pow(0.5, (i - x.i) / this.half);
    return { w: x.w * f, n: x.n * f };
  }
  add(r: MatchRow, i: number) {
    const w = r.outcome === "win" ? 1 : 0;
    const put = (x: { w: number; n: number; i: number }) => {
      const v = this.at(x, i);
      x.w = v.w + w, x.n = v.n + 1, x.i = i;
    };
    put(this.all);
    for (const k of keysOf(contextOf(r))) {
      if (!this.by.has(k)) this.by.set(k, { w: 0, n: 0, i });
      put(this.by.get(k)!);
    }
  }
  /** The chance to win a match. */
  p(c: ForecastContext | null, i: number): number {
    const a = this.at(this.all, i), base = (a.w + K / 2) / (a.n + K);
    let p = base;
    for (const k of c ? keysOf(c) : []) {
      const x = this.by.get(k);
      if (!x) continue;
      const v = this.at(x, i);
      p += (v.w / v.n - base) * v.n / (v.n + K_CTX);
    }
    return Math.min(0.8, Math.max(0.2, p));
  }
}

export function forecast(rows: MatchRow[], gapMin: number, now: Date, next: ForecastContext | null = null) {
  const ms = rows.filter((r) => r.mode !== "private" && (r.outcome === "win" || r.outcome === "loss")).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const byKey = new Map(ms.map((r) => [r.key, r])), models = MODELS.map((m) => ({ ...m, f: new Fading(m.half), err: 0 }));
  const judged: Judged[] = [];
  let i = 0, sessions = 0, off = 0;
  let live: { p: number; call: number; n: number; wins: number; context: ForecastContext } | null = null;
  /** The model that did best so far: only the past is looked at. */
  const best = () => (sessions < LEARN ? models[FIRST] : models.reduce((a, b) => (b.err < a.err - 1e-12 ? b : a)));
  for (const s of buildSessions(ms, gapMin, now).reverse()) {
    const all = s.keys.map((k) => byKey.get(k)!), head = all.slice(0, FORECAST_OF), n = head.length, wins = head.filter((r) => r.outcome === "win").length;
    if (i >= FORECAST_ROWS) {
      const c = contextOf(head[0]), p = best().f.p(best().ctx ? c : null, i);
      if (s.current && all.length < FORECAST_OF) live = { p, call: Math.round(p * FORECAST_OF), n, wins, context: c };
      else if (n >= FORECAST_MIN) {
        const call = Math.round(p * n);
        judged.push({ id: s.id, at: s.start, n, wins, call, who: wins > call ? "you" : wins < call ? "splats" : "even" });
        off += Math.abs(wins / n - p);
        for (const m of models) m.err += Math.pow(wins / n - m.f.p(m.ctx ? c : null, i), 2) * n;
        sessions++;
      }
    }
    for (const r of all) {
      i++;
      for (const m of models) m.f.add(r, i);
    }
  }
  const last = ms.length ? contextOf(ms[ms.length - 1]) : null, ctx = next ?? last, p = i >= FORECAST_ROWS && ctx ? best().f.p(best().ctx ? ctx : null, i) : null;
  return {
    /** Before a session: what SPLATS would say if you started now. */
    next: p == null || !ctx ? null : { p, call: Math.round(p * FORECAST_OF), context: ctx },
    /** The session being played, while its first ten matches are not over. */
    live,
    judged,
    you: judged.filter((x) => x.who === "you").length,
    splats: judged.filter((x) => x.who === "splats").length,
    /** How far off it is on average, in matches out of ten. */
    off: judged.length ? Math.round(off / judged.length * FORECAST_OF * 10) / 10 : null,
    need: Math.max(0, FORECAST_ROWS - ms.length),
  };
}
