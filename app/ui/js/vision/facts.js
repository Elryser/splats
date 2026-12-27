// What a film says (1.9.5), in facts the page puts into words: how many stood on each side at each of your deaths, the fights,
// the specials kept too long or lost, and the moment the match turned. Counts and seconds only, never a guess about intent.

/**
 * @typedef {[number, number]} Span from, to: seconds of the match
 * @typedef {{ v: number, len: number, who: (number | null)[], sure: boolean[], down: Span[][], ready: Span[][], counts: ([number, number][] | null)[] | null,
 *   hold: Span[][], blind: Span[], ink: (number[] | null)[], check: { seen: number, of: number, off: number, covered: number } }} Film
 * @typedef {{ t: number, back: number, k: number, side: number }} Death
 * @typedef {{ from: number, to: number, us: number, them: number, list: Death[], result: "won" | "lost" | "even" }} Fight
 * @typedef {{ t: number, back: number, us: number, them: number, first: boolean, traded: boolean, special: boolean, after: number, theirGain: number | null }} MyDeath
 */
/** @type {(list: Span[], t: number) => boolean} */
const inside = (list, t) => list.some(([a, b]) => t >= a && t < b);
/** Players of a side alive at `t` (0: yours, 1: theirs). @param {Film} film @param {number} side @param {number} t */
export function alive(film, side, t) {
  let n = 0;
  for (let k = side * 4; k < side * 4 + 4; k++) if (film.who[k] !== null && !inside(film.down[k], t)) n++;
  return n;
}
/** What is left on a counter at `t`. @param {Film} film @param {number} side @param {number} t @returns {number | null} */
export function left(film, side, t) {
  const c = film.counts?.[side];
  if (!c) return null;
  let v = null;
  for (const [a, n] of c) {
    if (a > t) break;
    v = n;
  }
  return v ?? c[0][1];
}

/** The two sides over the match: one entry each time somebody goes down or comes back. @param {Film} film @returns {[number, number, number][]} */
export function aliveSteps(film) {
  const ts = new Set([0]);
  for (const l of film.down) for (const [a, b] of l) ts.add(a).add(b);
  const out = [];
  for (const t of [...ts].filter((x) => x < film.len).sort((a, b) => a - b)) {
    const u = alive(film, 0, t), v = alive(film, 1, t);
    if (!out.length || out.at(-1)[1] !== u || out.at(-1)[2] !== v) out.push([t, u, v]);
  }
  return out;
}

/** Every death, in order. @param {Film} film @returns {Death[]} */
export function deaths(film) {
  return film.down.flatMap((l, k) => l.map(([t, back]) => ({ t, back, k, side: k < 4 ? 0 : 1 }))).sort((a, b) => a.t - b.t || a.k - b.k);
}

/** Deaths that follow each other closely are one fight. */
export const FIGHT_GAP = 6;
/** @param {Film} film @returns {Fight[]} */
export function fights(film) {
  /** @type {any[]} */
  const out = [];
  for (const d of deaths(film)) {
    const f = out.at(-1);
    if (f && d.t - f.to < FIGHT_GAP) {
      f.to = d.t;
      f.list.push(d);
    } else out.push({ from: d.t, to: d.t, list: [d] });
  }
  return out.map((f) => {
    const us = f.list.filter((d) => d.side === 0).length, them = f.list.length - us;
    return { from: f.from, to: f.to, us, them, list: f.list, result: us < them ? "won" : us > them ? "lost" : "even" };
  });
}

/** Your place on the strip, or null when it could not be told apart. @param {Film} film @param {number} me */
export const myPlace = (film, me) => {
  const k = film.who.indexOf(me);
  return k >= 0 && k < 4 ? k : null;
};

/** Each of your deaths, with what stood around it. @param {Film} film @param {number} me @returns {MyDeath[]} */
export function myDeaths(film, me) {
  const k = myPlace(film, me);
  if (k === null) return [];
  const all = deaths(film), fs = fights(film);
  return film.down[k].map(([t, back]) => {
    const before = Math.max(0, t - 0.15), f = fs.find((x) => t >= x.from && t <= x.to), mine = f?.list.filter((d) => d.side === 0) ?? [];
    const enemy = all.filter((d) => d.side === 1);
    const theirs = film.counts ? [left(film, 1, t), left(film, 1, Math.min(film.len, t + 15))] : null;
    return {
      t, back, us: alive(film, 0, before), them: alive(film, 1, before),
      first: mine.length > 1 && mine[0].k === k && mine[0].t === t,
      traded: enemy.some((d) => Math.abs(d.t - t) <= 2.5),
      special: inside(film.ready[k], t - 0.4) || film.ready[k].some(([, b]) => Math.abs(b - t) <= 0.5),
      after: all.filter((d) => d.side === 0 && d.k !== k && d.t > t && d.t <= t + 8).length,
      theirGain: theirs && theirs[0] !== null && theirs[1] !== null ? theirs[0] - theirs[1] : null,
    };
  });
}

/** How a player's specials went: how long each stayed ready, and those lost by being splatted with it. @param {Film} film @param {number} k */
export function specials(film, k) {
  /** @type {{ n: number, lost: number, held: number[], avg: number | null }} */
  const out = { n: 0, lost: 0, held: [], avg: null };
  for (const [a, b] of film.ready[k]) {
    if (b >= film.len - 0.5) continue; // still there at the end
    out.n++;
    if (film.down[k].some(([t]) => Math.abs(t - b) <= 0.6)) out.lost++;
    else out.held.push(Math.round((b - a) * 10) / 10);
  }
  out.avg = out.held.length ? out.held.reduce((x, y) => x + y, 0) / out.held.length : null;
  return out;
}

/** Seconds spent with more, as many and fewer players than them. @param {Film} film */
export function balance(film) {
  const s = aliveSteps(film), out = { more: 0, even: 0, fewer: 0 };
  s.forEach(([t, u, v], i) => {
    const d = (s[i + 1]?.[0] ?? film.len) - t;
    out[u > v ? "more" : u < v ? "fewer" : "even"] += d;
  });
  return out;
}

/** A whole side down at once. @param {Film} film */
export function wipes(film) {
  return aliveSteps(film).flatMap(([t, u, v]) => (u === 0 ? [{ t, side: 0 }] : v === 0 ? [{ t, side: 1 }] : []));
}

/**
 * The moment the match turned. With the counters: the longest run of the side that won, after which it never fell behind again; without
 * them: the last fight the losing side lost by two players or more.
 * @param {Film} film @param {string} outcome
 */
export function turning(film, outcome) {
  if (outcome !== "win" && outcome !== "loss") return null;
  const w = outcome === "win" ? 0 : 1;
  if (film.counts?.[w]) {
    const c = film.counts[w], o = 1 - w, runs = [];
    // Runs: the winner's counter going down without stopping for more than four seconds.
    for (let i = 1; i < c.length; i++) {
      const [t, n] = c[i], prev = c[i - 1], r = runs.at(-1);
      if (r && t - r.to <= 4) {
        r.to = t;
        r.n1 = n;
      } else runs.push({ from: t, to: t, n0: prev[1], n1: n });
    }
    // Ahead for good from the end of this run on.
    const ahead = (t) => {
      const a = left(film, w, t), b = left(film, o, t);
      return b === null || a < b;
    };
    const ends = runs.filter((r) => ahead(r.to + 0.1) && c.every(([t]) => t < r.to || ahead(t + 0.1)) && (film.counts[o] ?? []).every(([t]) => t < r.to || ahead(t + 0.1)));
    const r = ends.filter((x) => !ahead(Math.max(0, x.from - 0.2)))[0] ?? [...runs].sort((a, b) => b.n0 - b.n1 - (a.n0 - a.n1))[0];
    if (!r || r.n0 - r.n1 < 8) return null;
    const t = Math.max(0, r.from - 0.1);
    return { t: r.from, to: r.to, points: r.n0 - r.n1, side: w, us: alive(film, 0, t), them: alive(film, 1, t) };
  }
  const f = fights(film).filter((x) => (w === 0 ? x.them - x.us : x.us - x.them) >= 2).at(-1);
  return f ? { t: f.from, to: f.to, points: null, side: w, us: alive(film, 0, f.to + 0.1), them: alive(film, 1, f.to + 0.1) } : null;
}

/** One match in a few numbers, kept with the film so that a whole season can be read at once. @param {Film} film @param {number} me @param {string} outcome */
export function digest(film, me, outcome) {
  const k = myPlace(film, me), d = myDeaths(film, me), fs = fights(film), b = balance(film), sp = k === null ? null : specials(film, k);
  const mine = fs.filter((f) => f.us > 0 && k !== null && f.list.some((x) => x.k === k));
  return {
    deaths: d.length, out: d.filter((x) => x.us < x.them).length, even: d.filter((x) => x.us === x.them).length, up: d.filter((x) => x.us > x.them).length,
    first: d.filter((x) => x.first).length, group: mine.filter((f) => f.us > 1).length, traded: d.filter((x) => x.traded).length,
    lost: sp?.lost ?? null, held: sp?.avg ?? null, specials: sp?.n ?? null,
    fights: [fs.filter((f) => f.result === "won").length, fs.filter((f) => f.result === "lost").length, fs.filter((f) => f.result === "even").length],
    // Fights where the first one down is theirs, and how many of them were won; then the same when it is one of yours.
    opened: [0, 1].map((side) => {
      const l = fs.filter((f) => f.list[0].side === side);
      return [l.length, l.filter((f) => f.result === "won").length];
    }),
    balance: [Math.round(b.more), Math.round(b.even), Math.round(b.fewer)], wipes: [0, 1].map((s) => wipes(film).filter((x) => x.side === s).length), outcome,
  };
}
