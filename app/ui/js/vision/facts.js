// What a film says (1.9.5), in facts the page puts into words: how many stood on each side at each of your deaths, the fights,
// the specials kept too long or lost, and the moment the match turned. Counts and seconds only, never a guess about intent.

/**
 * @typedef {[number, number]} Span from, to: seconds of the match
 * @typedef {{ v: number, len: number, who: (number | null)[], sure: boolean[], down: Span[][], ready: Span[][], counts: ([number, number][] | null)[] | null,
 *   hold: Span[][], blind: Span[], ink: (number[] | null)[], check: { seen: number, of: number, off: number, covered: number, kills?: number[] },
 *   eyes?: { gauge: [number, number][], kills: [number, number | null][] } | null }} Film `eyes`: the special gauge of the player whose eyes the
 *   picture shows (percent), and each of their splats with the place that went down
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

/** The place of any of the eight, 0 to 3 on your side, 4 to 7 on theirs. @param {Film} film @param {number} ord */
export const placeOf = (film, ord) => {
  const k = film.who.indexOf(ord);
  return k >= 0 ? k : null;
};

/** How far the player's special was at `t`, in percent, when the gauge was seen. @param {Film} film @param {number} t @returns {number | null} */
export function gaugeAt(film, t) {
  let v = null;
  for (const [a, n] of film.eyes?.gauge ?? []) {
    if (a > t) break;
    v = n;
  }
  return v;
}
/** Splats of the player that follow each other closely, two at least. @param {Film} film @returns {{ from: number, to: number, who: (number | null)[] }[]} */
export function streaks(film) {
  /** @type {{ from: number, to: number, who: (number | null)[] }[]} */
  const out = [];
  for (const [t, k] of film.eyes?.kills ?? []) {
    const s = out.at(-1);
    if (s && t - s.to <= FIGHT_GAP) {
      s.to = t;
      s.who.push(k);
    } else out.push({ from: t, to: t, who: [k] });
  }
  return out.filter((s) => s.who.length > 1);
}

/** Each death of one of the eight, seen from their side ("us" is the player's own team). @param {Film} film @param {number} ord @returns {MyDeath[]} */
export function deathsOf(film, ord) {
  const k = placeOf(film, ord);
  if (k === null) return [];
  const all = deaths(film), fs = fights(film), own = k < 4 ? 0 : 1, other = 1 - own;
  return film.down[k].map(([t, back]) => {
    const before = Math.max(0, t - 0.15), f = fs.find((x) => t >= x.from && t <= x.to), mine = f?.list.filter((d) => d.side === own) ?? [];
    const enemy = all.filter((d) => d.side === other);
    const theirs = film.counts ? [left(film, other, t), left(film, other, Math.min(film.len, t + 15))] : null;
    return {
      t, back, us: alive(film, own, before), them: alive(film, other, before),
      first: mine.length > 1 && mine[0].k === k && mine[0].t === t,
      traded: enemy.some((d) => Math.abs(d.t - t) <= 2.5),
      special: inside(film.ready[k], t - 0.4) || film.ready[k].some(([, b]) => Math.abs(b - t) <= 0.5),
      after: all.filter((d) => d.side === own && d.k !== k && d.t > t && d.t <= t + 8).length,
      theirGain: theirs && theirs[0] !== null && theirs[1] !== null ? theirs[0] - theirs[1] : null,
    };
  });
}

/** Each of your deaths. @param {Film} film @param {number} me @returns {MyDeath[]} */
export const myDeaths = (film, me) => (myPlace(film, me) === null ? [] : deathsOf(film, me));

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

/** Seconds after a fight in which it pays off, or does not. */
export const AFTERMATH = 15;
/** Seconds between two specials that go together, and between a special and the fight it was for. */
const TOGETHER = 4, FOR_FIGHT = 9;
const round = (x) => Math.round(x * 10) / 10;

/**
 * Every fight with what stood before it and what came of it: the points of each side, and how long the side that lost it took to be
 * complete again, with the players it lost on the way.
 * @param {Film} film
 */
export function battles(film) {
  const all = deaths(film), full = [0, 1].map((s) => film.who.slice(s * 4, s * 4 + 4).filter((x) => x !== null).length);
  const steps = aliveSteps(film);
  return fights(film).map((f) => {
    const before = Math.max(0, f.from - 0.15), end = Math.min(film.len, f.to + AFTERMATH);
    const gain = film.counts ? [0, 1].map((s) => {
      const a = left(film, s, f.from), b = left(film, s, end);
      return a === null || b === null ? 0 : a - b;
    }) : null;
    let regroup = null;
    if (f.us !== f.them) {
      const side = f.us > f.them ? 0 : 1, back = steps.find(([t, u, v]) => t > f.to && (side ? v : u) === full[side]);
      regroup = { side, sec: back ? round(back[0] - f.to) : null, more: all.filter((d) => d.side === side && d.t > f.to && d.t < (back?.[0] ?? film.len)).length };
    }
    return {
      ...f, before: [alive(film, 0, before), alive(film, 1, before)], after: [alive(film, 0, f.to + 0.1), alive(film, 1, f.to + 0.1)],
      ready: [0, 1].map((s) => [0, 1, 2, 3].filter((i) => film.who[s * 4 + i] !== null && inside(film.ready[s * 4 + i], before)).length), opener: f.list[0].k, gain, regroup,
    };
  });
}

/** Every special used: with how many teammates' at the same time, and how the fight it was for ended, for its side. @param {Film} film */
export function uses(film) {
  /** @type {{ t: number, k: number, side: number, held: number, us: number, them: number, mates: number, fight: "won" | "lost" | "even" | null }[]} */
  const out = [];
  const fs = fights(film);
  film.ready.forEach((l, k) => {
    if (film.who[k] === null) return;
    const side = k < 4 ? 0 : 1;
    for (const [a, b] of l) {
      if (b >= film.len - 0.5 || film.down[k].some(([t]) => Math.abs(t - b) <= 0.6)) continue;
      const f = fs.find((x) => x.to >= b - 1 && x.from <= b + FOR_FIGHT), r = f?.result ?? null;
      out.push({ t: b, k, side, held: round(b - a), us: alive(film, side, b), them: alive(film, 1 - side, b), mates: 0, fight: r === null || r === "even" || !side ? r : r === "won" ? "lost" : "won" });
    }
  });
  for (const u of out) u.mates = out.filter((x) => x !== u && x.side === u.side && Math.abs(x.t - u.t) <= TOGETHER).length;
  return out.sort((a, b) => a.t - b.t);
}

/**
 * How each side played together, in counts that can be added from one match to the next. `adv`: fights won by two players or more, and
 * those that brought points. `regroup`: seconds to be complete again after a lost fight, and how many times. `solo`, `duo`: specials used
 * alone or together, and those whose fight was won. `late`: deaths while already fewer, and all deaths.
 * @param {Film} film
 */
export function teamwork(film) {
  const b = battles(film), u = uses(film), all = deaths(film);
  return [0, 1].map((s) => {
    const won = b.filter((f) => f.gain && (s ? f.us - f.them : f.them - f.us) >= 2), lost = b.filter((f) => f.regroup?.side === s), timed = lost.filter((f) => f.regroup.sec !== null);
    const mine = u.filter((x) => x.side === s), pair = (l) => [l.length, l.filter((x) => x.fight === "won").length], own = all.filter((d) => d.side === s);
    const sp = [0, 1, 2, 3].filter((i) => film.who[s * 4 + i] !== null).map((i) => specials(film, s * 4 + i));
    return {
      adv: [won.length, won.filter((f) => f.gain[s] >= PAYS).length], regroup: [round(timed.reduce((n, f) => n + f.regroup.sec, 0)), timed.length], more: lost.reduce((n, f) => n + f.regroup.more, 0),
      solo: pair(mine.filter((x) => !x.mates)), duo: pair(mine.filter((x) => x.mates)), lost: [sp.reduce((n, x) => n + x.lost, 0), sp.reduce((n, x) => n + x.n, 0)],
      late: [own.filter((d) => alive(film, s, Math.max(0, d.t - 0.15)) < alive(film, 1 - s, Math.max(0, d.t - 0.15))).length, own.length],
    };
  });
}
/** Points from which an advantage was worth something. */
const PAYS = 5;

/**
 * What the team could work on in this match, the clearest first, each with the moments that show it. Only what is plainly there: a gap
 * with the side in front, or something that happened again and again.
 * @param {Film} film
 */
export function lessons(film) {
  const [us, them] = teamwork(film), b = battles(film), u = uses(film);
  /** @type {{ id: string, weight: number, v: Record<string, number>, parts: { from: number, to: number }[] }[]} */
  const out = [];
  const cut = (list, from, to) => list.map((x) => ({ from: Math.max(0, round((x.from ?? x.t) - from)), to: Math.min(film.len, round((x.to ?? x.t) + to)) }));
  const wasted = b.filter((f) => f.gain && f.them - f.us >= 2 && f.gain[0] < PAYS);
  if (wasted.length >= 2 && wasted.length / us.adv[0] >= 0.5) out.push({ id: "wasted", weight: wasted.length / us.adv[0] + wasted.length * 0.08, v: { n: wasted.length, of: us.adv[0] }, parts: cut(wasted, 3, 10) });
  const mean = ([sum, n]) => (n ? sum / n : null), a = mean(us.regroup), t = mean(them.regroup), slow = b.filter((f) => f.regroup?.side === 0 && f.regroup.sec !== null).sort((x, y) => y.regroup.sec - x.regroup.sec).slice(0, 4).sort((x, y) => x.from - y.from);
  if (a !== null && t !== null && us.regroup[1] >= 3 && them.regroup[1] >= 3 && a - t >= 3) out.push({ id: "regroup", weight: (a - t) / 6, v: { us: Math.round(a), them: Math.round(t) }, parts: cut(slow, 2, 12) });
  if (us.more >= 3 && us.more > them.more) out.push({ id: "stagger", weight: us.more / 6, v: { n: us.more }, parts: cut(b.filter((f) => f.regroup?.side === 0 && f.regroup.more), 2, 14) });
  const all = us.solo[0] + us.duo[0], alone = u.filter((x) => !x.side && !x.mates && x.fight !== "won");
  if (all >= 5 && us.solo[0] / all >= 0.6 && us.duo[0] >= 2 && us.duo[1] / us.duo[0] > us.solo[1] / us.solo[0]) out.push({ id: "solo", weight: us.solo[0] / all - us.solo[1] / us.solo[0] + 0.2, v: { n: us.solo[0], of: all, won: us.duo[1], pairs: us.duo[0] }, parts: cut(alone, 4, 8) });
  if (us.lost[0] >= 3 && us.lost[0] / us.lost[1] >= 0.3 && us.lost[0] > them.lost[0]) {
    const gone = [0, 1, 2, 3].flatMap((k) => film.ready[k].filter(([, e]) => film.down[k].some(([x]) => Math.abs(x - e) <= 0.6)).map(([, e]) => ({ t: e }))).sort((x, y) => x.t - y.t);
    out.push({ id: "lost", weight: us.lost[0] / us.lost[1] + 0.2, v: { n: us.lost[0], them: them.lost[0] }, parts: cut(gone, 7, 2) });
  }
  if (us.late[0] >= 4 && us.late[0] / us.late[1] >= 0.35 && us.late[0] / us.late[1] - them.late[0] / Math.max(1, them.late[1]) >= 0.1) {
    const l = deaths(film).filter((d) => !d.side && alive(film, 0, Math.max(0, d.t - 0.15)) < alive(film, 1, Math.max(0, d.t - 0.15)));
    out.push({ id: "late", weight: us.late[0] / us.late[1] + 0.1, v: { n: us.late[0], of: us.late[1] }, parts: cut(l, 7, 2) });
  }
  const opened = b.filter((f) => f.result === "lost" && f.list[0].side === 0), by = [0, 1, 2, 3].map((k) => opened.filter((f) => f.opener === k)).sort((x, y) => y.length - x.length)[0];
  if (by.length >= 3 && by.length / opened.length >= 0.5) out.push({ id: "opener", weight: by.length / opened.length, v: { ord: /** @type {number} */ (film.who[by[0].opener]), n: by.length, of: opened.length }, parts: cut(by, 7, 4) });
  return out.sort((x, y) => y.weight - x.weight).slice(0, 3);
}

/** One match in a few numbers, kept with the film so that a whole season can be read at once. @param {Film} film @param {number} me @param {string} outcome */
export function digest(film, me, outcome) {
  const k = myPlace(film, me), d = myDeaths(film, me), fs = fights(film), b = balance(film), sp = k === null ? null : specials(film, k);
  const mine = fs.filter((f) => f.us > 0 && k !== null && f.list.some((x) => x.k === k));
  return {
    // Each death: when, how many stood on each side, and what came with it (1 first to fall, 2 special lost, 4 traded).
    list: d.map((x) => [x.t, x.us, x.them, (x.first ? 1 : 0) | (x.special ? 2 : 0) | (x.traded ? 4 : 0)]),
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
    team: teamwork(film), seats: film.who.flatMap((ord, p) => (ord === null ? [] : [seatOf(film, ord, p, fs)])),
  };
}

/** The same for each of the eight: who falls first, who is traded, what becomes of their specials. @param {Film} film @param {number} ord @param {number} k @param {Fight[]} fs */
function seatOf(film, ord, k, fs) {
  const d = deathsOf(film, ord), sp = specials(film, k), side = k < 4 ? "us" : "them", u = uses(film).filter((x) => x.k === k);
  return {
    ord, deaths: d.length, first: d.filter((x) => x.first).length, group: fs.filter((f) => f[side] > 1 && f.list.some((x) => x.k === k)).length, traded: d.filter((x) => x.traded).length, out: d.filter((x) => x.us < x.them).length,
    specials: sp.n, lost: sp.lost, held: round(sp.held.reduce((a, b) => a + b, 0)), solo: u.filter((x) => !x.mates).length,
  };
}
