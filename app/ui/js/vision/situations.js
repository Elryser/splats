// What happens in a match, as whoever comments it would say (1.9.5): a side down at once, a fight turned around, an advantage that brings
// nothing, specials kept for one push, the objective stopped and taken back. For both teams alike, since one often watches a match where one
// has no side. Only counts and seconds read on the picture; while the match is on, nothing is said before it is certain.
import { AFTERMATH, alive, aliveSteps, battles, FIGHT_GAP, left, unseen, uses, wipes } from "./facts.js";
import { runs } from "./coach.js";

/**
 * @typedef {{ id: string, side: 0 | 1 | null, good: boolean, t: number, to: number, known: number, weight: number, v: Record<string, number>, k: number | null, ks?: number[] }} Situation
 * `side`: the team it is about; `good`: for that team; `t`: where to look; `known`: when it could be said; `k`: the place of the player it names; `ks`: those whose
 * special it is about, to name it (1.9.6)
 */
/** Seconds that make a stretch worth saying: alone against several, with more players, without a point, with specials to spare. */
const ALONE = 7, GRIP = 25, QUIET = 45, STANDS = 2.5;
/** Three down in this time is a side that falls at once. */
const BURST = 4;
/** Seconds between two specials that go together, and after an opening for it to have been taken. */
const TOGETHER = 4, TAKEN = 12;
/** Falling again so soon after a return, and how many of those in how long, is a side that cannot get out of its base; specials ready and kept for so long help nobody. */
const SOON = 9, CAUGHT = 3, SHUT = 35, KEPT = 20;
/** Seconds without a picture that a situation can hold; and those that are true as soon as the picture is back, where the others need to be seen happening. */
const HIDDEN = 2, STANDING = new Set(["armed", "window", "close", "final", "overtime", "ko"]);
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100, sec = (x) => Math.max(1, Math.round(x));

/** Stretches of consecutive steps where `on` holds. @template T @param {[number, ...any[]][]} steps @param {number} len @param {(s: any[]) => T | null} on @returns {{ from: number, to: number, all: T[] }[]} */
function where(steps, len, on) {
  /** @type {{ from: number, to: number, all: any[] }[]} */
  const out = [];
  let open = null;
  steps.forEach((s, i) => {
    const v = on(s), to = steps[i + 1]?.[0] ?? len;
    if (v === null) return void (open = null);
    if (!open) out.push(open = { from: s[0], to, all: [v] });
    else {
      open.to = to;
      open.all.push(v);
    }
  });
  return out;
}

/**
 * @param {import("./facts.js").Film} film @param {{ live?: boolean, rule?: string | null, roles?: (string | null)[] | null }} [o] `live`: the film stops where the match is now; `roles`: the part of
 * each of the eight, as their weapon and their kit say it (analyze/roles.ts)
 * @returns {Situation[]} in the order in which they could be told
 */
export function situations(film, { live = false, rule = null, roles = null } = {}) {
  /** @type {Situation[]} */
  const out = [];
  const len = film.len, L = rule === "turf" ? 180 : 300, both = !!(film.counts?.[0] && film.counts?.[1]), fs = battles(film), steps = aliveSteps(film);
  /** @type {(id: string, side: 0 | 1 | null, t: number, weight: number, v?: Record<string, number>, o?: { to?: number, known?: number, good?: boolean, k?: number | null, ks?: number[] }) => void} */
  const say = (id, side, t, weight, v = {}, { to = t, known = to, good = true, k = null, ks } = {}) => {
    if (unseen(film, t, to) > HIDDEN || (!STANDING.has(id) && (film.blind ?? []).some(([a, b]) => t >= a - 0.1 && t <= b + 0.6))) return;
    if (!live || known <= len + 0.01) out.push({ id, side, good, t: r1(Math.max(0, t)), to: r1(Math.min(len, to)), known: r1(known), weight: r2(Math.min(1, weight)), v, k, ...(ks ? { ks } : {}) });
  };
  const part = (k) => roles?.[k] ?? null, spent = uses(film);
  const S = (x) => /** @type {0 | 1} */ (x), up = (s, t) => alive(film, s, t), over = (t) => len - t < 8;

  // ---- the fights
  const swept = wipes(film).filter((w, i, l) => !l.slice(0, i).some((x) => x.side === w.side && w.t - x.t < 8));
  for (const w of swept) say("wipe", S(w.side), w.t, 0.9, {}, { good: false });
  fs.forEach((f, i) => {
    if (f.us + f.them < 2) return;
    const w = f.result === "won" ? 0 : f.result === "lost" ? 1 : null, told = f.to + FIGHT_GAP;
    for (const s of [0, 1]) {
      const l = f.list.filter((d) => d.side === s).map((d) => d.t), j = l.findIndex((t, n) => n + 2 < l.length && l[n + 2] - t <= BURST);
      if (j >= 0 && !swept.some((x) => x.side === s && x.t >= f.from && x.t <= f.to + 0.2)) say("burst", S(s), l[j], 0.7, { n: 3, sec: sec(l[j + 2] - l[j]) }, { to: l[j + 2], good: false });
    }
    if (w === null) return f.us > 1 ? say("even", null, f.from, 0.25, { n: f.us }, { to: f.to, known: told }) : undefined;
    const o = 1 - w, n = w ? f.us : f.them, m = w ? f.them : f.us, plain = n - m >= 2, total = swept.some((x) => x.side === o && x.t >= f.from && x.t <= f.to + 0.2);
    // The worst moment of whoever won it: before the first one fell, or on the way.
    const worst = [f.before, ...f.list.map((d) => [up(0, d.t + 0.05), up(1, d.t + 0.05)])].sort((a, b) => a[w] - a[o] - (b[w] - b[o]))[0];
    if (worst[w] < worst[o] && n >= 2) say("turned", S(w), f.from, 0.66 + (worst[o] - worst[w]) * 0.08, { us: worst[w], them: worst[o] }, { to: f.to, known: told });
    else if (i === 0 && f.from < 45 && plain) say("start", S(w), f.from, 0.5, { n, m }, { to: f.to, known: told });
    else if (!total) say("won", S(w), f.from, plain ? 0.45 : 0.28, { n, m }, { to: f.to, known: told });
    // Who fell first, and what their weapon is there for: opening the way, or holding from afar.
    const first = f.opener, fs1 = first < 4 ? 0 : 1, back = [0, 1, 2, 3].map((x) => o * 4 + x).filter((x) => film.who[x] !== null && part(x) === "back");
    if (fs1 === w && part(first) === "aggro" && n >= 2 && f.list[1] && f.list[1].side === o && f.list[1].t - f.from <= 4) say("entry", S(w), f.from, 0.5, { n, m }, { to: f.to, known: told, k: first });
    if (fs1 === o && part(first) === "back" && n >= 2) say("backDown", S(o), f.from, 0.56, { n, m }, { to: f.to, known: told, good: false, k: first });
    else if (back.length && n >= 2 && back.every((x) => film.down[x].some(([a, b]) => a < f.from - 1 && b > f.from + 1))) say("noBack", S(o), f.from, 0.52, { n, m }, { to: f.to, known: told, good: false, k: back[0] });
    const used = (x) => spent.filter((u) => u.side === x && u.t >= f.from - 5 && u.t <= f.to + 1), theirs = used(o);
    if (theirs.length >= 2 && used(w).length === 0 && n > m) say("against", S(w), f.from, 0.54 + theirs.length * 0.05, { n: theirs.length }, { to: f.to, known: told, ks: theirs.map((u) => u.k) });
    if (f.regroup && f.regroup.more >= 2 && f.regroup.sec !== null && f.regroup.sec >= 12) say("trickle", S(o), f.to, 0.5 + f.regroup.more * 0.06, { n: f.regroup.more, sec: sec(f.regroup.sec) }, { to: f.to + f.regroup.sec, good: false });
    if (!f.gain || !plain || over(f.to) || (left(film, w, f.to) ?? 0) <= 0) return;
    const g = f.gain[w];
    if (g >= 5) say("conv", S(w), f.to, 0.42 + g / 90, { n: g }, { to: f.to + AFTERMATH });
    else if (g < 1) say("wasted", S(w), f.to, 0.62, { us: f.after[w], them: f.after[o] }, { to: f.to + AFTERMATH, good: false });
  });

  // ---- how many stand
  for (const s of [0, 1]) {
    for (const x of where(steps, len, ([, u, v]) => ((s ? v : u) === 1 && (s ? u : v) >= 2 ? (s ? u : v) : null))) {
      const d = x.to - x.from, k = [0, 1, 2, 3].map((i) => s * 4 + i).find((i) => film.who[i] !== null && !film.down[i].some(([a, b]) => x.from + 0.1 >= a && x.from + 0.1 < b)) ?? null;
      if (d < ALONE) continue;
      // Alone, and nothing was lost meanwhile: that is worth more than having stood there.
      const lost = both ? (left(film, 1 - s, x.from) ?? 100) - (left(film, 1 - s, Math.min(len, x.to + 1)) ?? 100) : null;
      if (!live && lost !== null && lost < 1 && x.to < len - 2 && !swept.some((w) => w.side === s && w.t >= x.from && w.t <= x.to + 1)) say("held1", S(s), x.from, 0.5 + d / 50, { n: Math.min(...x.all), sec: sec(d) }, { to: x.to, known: x.to + 1, k });
      else say("last", S(s), x.from, 0.45 + d / 60, { n: Math.min(...x.all), sec: sec(d) }, { to: x.to, known: x.from + ALONE, k });
    }
    for (const x of where(steps, len, ([, u, v]) => ((s ? v - u : u - v) > 0 ? 1 : null))) if (x.to - x.from >= GRIP) say("grip", S(s), x.from, 0.35 + (x.to - x.from) / 160, { sec: sec(x.to - x.from) }, { to: x.to, known: x.from + GRIP });
  }

  // ---- a side that cannot get out: down again right after each return
  for (const s of [0, 1]) {
    const again = [0, 1, 2, 3].flatMap((i) => film.down[s * 4 + i].flatMap(([a], j, l) => (j && a - l[j - 1][1] < SOON ? [a] : []))).sort((a, b) => a - b);
    for (let i = 0; i < again.length;) {
      let j = i;
      while (again[j + 1] !== undefined && again[j + 1] - again[i] <= SHUT) j++;
      if (j - i + 1 >= CAUGHT) say("locked", S(s), again[i], 0.6 + (j - i) * 0.05, { n: j - i + 1, sec: SOON }, { to: again[j], known: again[i + CAUGHT - 1], good: false });
      i = j + 1;
    }
    if (rule === "zones") for (const [a, b] of film.hold[s] ?? []) if (b - a >= 40) say("held", S(s), a, 0.36 + (b - a) / 220, { sec: sec(b - a) }, { to: b, known: a + 40 });
  }

  // ---- the objective
  if (both) {
    const rs = [runs(film, 0), runs(film, 1)], moves = [...new Set(film.counts.flatMap((c) => c.map(([t]) => t)))].filter((t) => t > 0).sort((a, b) => a - b), n = (s, t) => left(film, s, t) ?? 100;
    for (const s of [0, 1]) {
      for (const r of rs[s]) {
        if (r.points >= 25) say("long", S(s), r.from, 0.5 + r.points / 150, { n: r.points, sec: sec(r.to - r.from) }, { to: r.to, known: r.from + 1 });
        else if (r.points >= 4) say("run", S(s), r.from, 0.28 + r.points / 110, { n: r.points, sec: sec(r.to - r.from) }, { to: r.to, known: r.from + 1 });
        const won = fs.some((f) => (s ? f.them > f.us ? 0 : f.us > f.them ? 1 : null : f.us > f.them ? 1 : f.them > f.us ? 0 : null) === 1 - s && f.to >= r.to - 5 && f.to <= r.to + 3);
        if (r.n1 > 0 && r.n1 <= 8 && r.points >= 3 && !film.counts[s].some(([t, v]) => v === 0 && t < r.to + 12)) say("koSaved", S(1 - s), r.to, 0.78, { n: r.n1 }, { known: r.to + 12 });
        else if (won && r.n1 > 0 && r.points >= 4) say("stopped", S(1 - s), r.to, 0.42, { n: r.n1 }, { known: r.to + 4 });
        const next = rs[1 - s].find((x) => x.from > r.to && x.from - r.to <= 25);
        if (next && next.points >= 3 && r.points >= 4 && !rs[s].some((x) => x.from > r.to && x.from < next.from)) {
          const push = spent.filter((u) => u.side === 1 - s && u.t >= next.from - 9 && u.t <= next.from + 1);
          if (push.length > 1) say("retakeSp", S(1 - s), r.to, 0.46 + push.length * 0.05, { n: push.length, sec: sec(next.from - r.to) }, { to: next.from, ks: push.map((u) => u.k) });
          else say("retake", S(1 - s), r.to, 0.4, { sec: sec(next.from - r.to) }, { to: next.from });
        }
      }
      const near = film.counts[s].find(([, v]) => v <= 10 && v > 0), ko = film.counts[s].find(([, v]) => v === 0);
      if (near && !(ko && ko[0] - near[0] < 4)) say("close", S(s), near[0], 0.6, { n: near[1] });
      if (ko) say("ko", S(s), ko[0], 1);
    }
    let first = null, gap = 0;
    for (const t of moves) {
      const d = n(1, t) - n(0, t), lead = d > 0 ? 0 : d < 0 ? 1 : null;
      if (lead === null) continue;
      if (first !== null && lead !== first) {
        if (gap >= 25) say("comeback", S(lead), t, 0.95, { n: gap });
        else say("lead", S(lead), t, 0.62, { a: n(lead, t), b: n(1 - lead, t) });
        gap = 0;
      }
      first = lead;
      gap = Math.max(gap, Math.abs(d));
    }
    [0, ...moves].forEach((t, i, all) => {
      const to = all[i + 1] ?? len;
      if (to - t >= QUIET) say("quiet", null, t, 0.28 + (to - t) / 220, { sec: sec(to - t) }, { to, known: t + QUIET });
    });
    if (rule !== "turf" && len > L - 58 && !film.counts.some((c) => c.some(([t, v]) => v === 0 && t <= L - 60))) say("final", null, L - 60, 0.45, { a: n(0, L - 60), b: n(1, L - 60), us: up(0, L - 60), them: up(1, L - 60) });
    if (len > L + 1.5) say("overtime", null, L, 0.7, { a: n(0, L), b: n(1, L) });
  }

  // ---- the specials
  const cuts = [...new Set([0, ...film.ready.flat(), ...film.down.flat()].flat())].filter((t) => t < len).sort((a, b) => a - b), state = cuts.map((t) => {
    const at = t + 0.05, has = [0, 1].map((s) => [0, 1, 2, 3].filter((i) => film.who[s * 4 + i] !== null && film.ready[s * 4 + i].some(([a, b]) => at >= a && at < b)).length);
    return /** @type {[number, ...number[]]} */ ([t, has[0], has[1], up(0, at), up(1, at)]);
  });
  /** The places of a side whose special is ready. */
  const readyAt = (s, t) => [0, 1, 2, 3].map((i) => s * 4 + i).filter((i) => film.who[i] !== null && film.ready[i].some(([a, b]) => t >= a - 0.1 && t < b));
  for (const s of [0, 1]) {
    const own = (x) => x[1 + s], other = (x) => x[2 - s], stand = (x) => x[3 + s] - x[4 - s];
    for (const x of where(state, len, (q) => (stand(q) >= 2 && own(q) >= 2 ? q : null))) {
      if (x.to - x.from < STANDS || over(x.from)) continue;
      const [q] = x.all, v = { us: q[3 + s], them: q[4 - s], n: own(q) }, end = Math.min(len, x.to + TAKEN), gain = both ? (left(film, s, x.from) ?? 100) - (left(film, s, end) ?? 100) : 0;
      const taken = gain >= 5 || fs.some((f) => (s ? f.us : f.them) >= 2 && (s ? f.us > f.them : f.them > f.us) && f.from > x.from && f.from < end);
      if (taken || !both || len < x.to + TAKEN) say("window", S(s), x.from, 0.5, v, { to: x.to, known: x.from + STANDS });
      else say("missed", S(s), x.from, 0.6, v, { to: x.to, known: x.to + TAKEN, good: false });
    }
    for (const x of where(state, len, (q) => (own(q) >= 3 && other(q) <= 1 ? own(q) : null))) if (x.to - x.from >= STANDS) say("armed", S(s), x.from, 0.48, { n: Math.max(...x.all) }, { to: x.to, known: x.from + STANDS, ks: readyAt(s, x.from + STANDS) });
    for (const x of where(state, len, (q) => (own(q) >= 3 ? own(q) : null))) if (x.to - x.from >= KEPT && !over(x.from + KEPT)) say("hoard", S(s), x.from, 0.44 + (x.to - x.from) / 120, { n: Math.min(...x.all), sec: sec(x.to - x.from) }, { to: x.to, known: x.from + KEPT, good: false, ks: readyAt(s, x.from + KEPT) });
    const mine = spent.filter((u) => u.side === s);
    for (let i = 0; i < mine.length;) {
      let j = i;
      while (mine[j + 1] && mine[j + 1].t - mine[j].t <= TOGETHER) j++;
      const n = j - i + 1, last = mine[j];
      if (n > 1) say(last.fight === "won" ? "comboWon" : last.fight === "lost" ? "comboLost" : "combo", S(s), mine[i].t, last.fight === "won" ? 0.55 : last.fight === "lost" ? 0.55 : 0.36, { n }, { to: last.t, known: last.t + 9, good: last.fight !== "lost", ks: mine.slice(i, j + 1).map((u) => u.k) });
      else if (last.them - last.us >= 2) say("desperate", S(s), last.t, 0.36, { us: last.us, them: last.them }, { good: false, k: last.k, ks: [last.k] });
      i = j + 1;
    }
    const gone = [0, 1, 2, 3].flatMap((i) => film.ready[s * 4 + i].filter(([, b]) => film.down[s * 4 + i].some(([t]) => Math.abs(t - b) <= 0.6)).map(([, b]) => [b, s * 4 + i])).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < gone.length;) {
      let j = i;
      while (gone[j + 1] !== undefined && gone[j + 1][0] - gone[i][0] <= 5) j++;
      if (j > i) say("lost2", S(s), gone[i][0], 0.5 + (j - i) * 0.08, { n: j - i + 1 }, { to: gone[j][0], good: false, ks: gone.slice(i, j + 1).map((x) => x[1]) });
      i = j + 1;
    }
  }

  // ---- whoever carries the objective
  const place = (t) => film.line?.findLast(([a]) => a <= t + 0.3)?.[1] ?? null;
  for (const [a, b, k] of film.carry ?? []) {
    const s = S(k < 4 ? 0 : 1), x = place(a), y = place(b), n = x === null || y === null ? null : Math.round((y - x) * (s ? -1 : 1)), fell = film.down[k].some(([t]) => t >= b - 1.2 && t <= b + 1.6);
    if (rule === "clams") {
      if (b - a >= 2) say("clam", s, a, 0.4, { sec: sec(b - a) }, { to: b, k });
    } else if (b - a >= 3) say(n === null || n < 3 ? "carry" : "push", s, a, n === null ? 0.35 : 0.35 + Math.max(0, n) / 140, n === null || n < 3 ? { sec: sec(b - a) } : { sec: sec(b - a), n }, { to: b, k });
    if (fell && b - a >= 1.2) say(rule === "clams" ? "clamLost" : "dropped", s, b, 0.42, {}, { good: false, k });
  }
  return out.sort((x, y) => x.known - y.known || y.weight - x.weight);
}

/** Every one of them, for the words: each has its text, and the pages count on it. */
export const SITUATIONS = ["wipe", "burst", "even", "turned", "start", "won", "trickle", "conv", "wasted", "last", "grip", "long", "run", "stopped", "retake", "close", "ko", "comeback", "lead", "quiet", "final", "overtime", "window", "missed", "armed",
  "comboWon", "comboLost", "combo", "desperate", "lost2", "clam", "carry", "push", "dropped", "clamLost",
  "entry", "backDown", "noBack", "against", "held1", "locked", "held", "koSaved", "retakeSp", "hoard"];
/** From this weight on, one is worth a line without being asked for. */
export const PLAIN = 0.42;
