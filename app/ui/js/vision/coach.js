// What a coach would point at (1.9.5). Each finding is one idea the teaching of the game keeps coming back to: do not trade while
// already fewer, wait for the others and start again together, use specials together and not on the way down, turn an advantage into
// points, stay alive while the counter runs, look at the match from where the counter moved. Each one is counted on this very match,
// says nothing when it is not plain, and comes with the moments that show it. What it is worth depends on the part each player has in
// the team (analyze/roles.ts): whoever opens may fall first, whoever holds from afar should be the last one standing.
import { alive, balance, battles, deaths, deathsOf, fights, gaugeAt, left, placeOf, specials, streaks, teamwork, unseen, uses, wipes } from "./facts.js";

/**
 * @typedef {{ from: number, to: number }} Part
 * @typedef {{ id: string, who: "team" | "you", good: boolean, theme: string, weight: number, v: Record<string, number>, parts: Part[], role?: string | null }} Finding
 * @typedef {{ ord: number, role?: string | null, kills: number | null, deaths: number | null, specials: number | null }} Player
 * @typedef {Partial<Record<string, { kills: number, deaths: number, specials: number }>>} Norms what each role does per minute
 */
/** What a finding about one player weighs for their role; 0: not worth saying at all. */
const LEAN = {
  aggro: { safe: 0.4, closing: 0.6, life: 0.7, front: 1.4, opens: 1.3, paid: 0.9, picked: 0.9, kept: 1.1, gauge: 0.9, uncover: 0.7, early: 0.8 },
  mid: { cover: 1.3, uncover: 1.5, alone: 1.1, paid: 1.1 },
  support: { kept: 1.3, useless: 1.3, gauge: 1.3, hitYou: 1.1, front: 0.5, opens: 0.8, cover: 1.1, useful: 1.2 },
  back: { picked: 1.4, alone: 1.3, early: 1.6, safe: 1.3, life: 1.2, front: 0, again: 1.1, paid: 1.1, uncover: 1.2, hitYou: 1.2 },
};
/** How often each role is expected to be the first of its side to fall. */
const FALLS_FIRST = { aggro: 0.36, mid: 0.26, support: 0.2, back: 0.13 };
const round = (x) => Math.round(x * 10) / 10;
const sum = (l, f = (x) => x) => l.reduce((n, x) => n + f(x), 0);

/** From this number on, a counter first read a little late had not gone far. */
const NEAR = 95;
/** The stretches where a side scores without stopping for more than four seconds, with how many stood at its start. @param {import("./facts.js").Film} film @param {number} side */
export function runs(film, side) {
  /** @type {{ from: number, to: number, n0: number, n1: number, us: number, them: number }[]} */
  const out = [];
  const c = film.counts?.[side] ?? [];
  c.forEach(([t, n], i) => {
    // The first number seen says where the counter was, not that it moved: except a few points down on a match seen from its start.
    const prev = c[i - 1]?.[1] ?? (n >= NEAR && unseen(film, 0, t) <= 1 ? 100 : n), r = out.at(-1);
    if (n >= prev) return;
    if (r && t - r.to <= 4) {
      r.to = t;
      r.n1 = n;
    } else {
      const b = Math.max(0, t - 0.1);
      out.push({ from: t, to: t, n0: prev, n1: n, us: alive(film, 0, b), them: alive(film, 1, b) });
    }
  });
  return out.map((r) => ({ ...r, points: r.n0 - r.n1 }));
}

/** Stretches where a side is not complete, with how many it lost in each. @param {import("./facts.js").Film} film @param {number} side */
export function short(film, side) {
  const all = film.down.slice(side * 4, side * 4 + 4).flat().sort((a, b) => a[0] - b[0]), out = [];
  for (const [a, b] of all) {
    const s = out.at(-1);
    if (s && a <= s.to) {
      s.to = Math.max(s.to, b);
      s.n++;
    } else out.push({ from: a, to: b, n: 1 });
  }
  return out;
}

/** How likely chance alone gives `n` or more out of `of`, each with probability `p`. */
function chance(n, of, p) {
  let out = 0, c = 1;
  for (let i = 0; i <= of; i++) {
    if (i >= n) out += c * p ** i * (1 - p) ** (of - i);
    c = (c * (of - i)) / (i + 1);
  }
  return out;
}
/** Seconds after a special during which it is still about. */
const IN_THE_AIR = 6;
/** The part of the match spent within so many seconds of one of these times. */
function covered(times, after, len) {
  let n = 0, to = 0;
  for (const t of [...times].sort((a, b) => a - b)) {
    const a = Math.max(to, t), b = Math.min(len, t + after);
    if (b > a) n += b - a;
    to = Math.max(to, b);
  }
  return n / len;
}
/** A death answered: one of theirs goes down with it, or just after. */
const answered = (all, d) => all.some((x) => x.side !== d.side && x.t > d.t - 2.5 && x.t <= d.t + 4);

/**
 * Everything plain in this match, for the team and for one of its players, the clearest first.
 * @param {import("./facts.js").Film} film @param {number} who their place in SplatNet's list @param {string} outcome
 * @param {{ players?: Player[], norms?: Norms | null }} [team] the part and the score of each of the eight
 * @returns {Finding[]}
 */
export function findings(film, who, outcome, team = {}) {
  /** @type {Finding[]} */
  const out = [];
  const [us, them] = teamwork(film), b = battles(film), u = uses(film), all = deaths(film), ours = all.filter((d) => !d.side), theirs = all.filter((d) => d.side), len = film.len;
  const lost = b.filter((f) => f.result === "lost"), counts = !!(film.counts?.[0] && film.counts?.[1]), mineRuns = counts ? runs(film, 0) : [], theirRuns = counts ? runs(film, 1) : [];
  const cut = (list, before, after) => list.map((x) => ({ from: Math.max(0, round((x.from ?? x.t) - before)), to: Math.min(len, round((x.to ?? x.t) + after)) }));
  const say = (id, theme, weight, v, parts, o = {}) => out.push({ id, who: "team", good: false, theme, weight: round(weight * 10) / 10, v, parts, ...o });
  const mean = ([total, n]) => (n ? total / n : null);
  const seat = (k) => team.players?.find((p) => p.ord === film.who[k]) ?? null, roleAt = (k) => seat(k)?.role ?? null;
  /** Whose counter runs at `t`: 0, 1, or null when nobody holds. */
  const holder = (at) => (mineRuns.some((r) => at >= r.from - 1 && at <= r.to + 1) ? 0 : theirRuns.some((r) => at >= r.from - 1 && at <= r.to + 1) ? 1 : null);

  // ---- numbers
  const a = mean(us.regroup), t = mean(them.regroup), enough = us.regroup[1] >= 3 && them.regroup[1] >= 3;
  if (enough && a - t >= 3) say("regroup", "numbers", 0.4 + (a - t) / 10, { us: Math.round(a), them: Math.round(t) }, cut(b.filter((f) => f.regroup?.side === 0 && f.regroup.sec !== null).sort((x, y) => y.regroup.sec - x.regroup.sec).slice(0, 4).sort((x, y) => x.from - y.from), 2, 12));
  if (enough && t - a >= 3) say("fast", "numbers", 0.3 + (t - a) / 10, { us: Math.round(a), them: Math.round(t) }, [], { good: true });
  const loop = short(film, 0).sort((x, y) => y.n - x.n || y.to - y.from - (x.to - x.from))[0];
  if (loop && loop.n >= 4 && loop.to - loop.from >= 18) say("loop", "numbers", 0.35 + (loop.to - loop.from) / 60 + loop.n * 0.05, { sec: Math.round(loop.to - loop.from), n: loop.n }, cut([loop], 3, 0));
  if (us.late[0] >= 4 && us.late[0] / us.late[1] >= 0.35 && us.late[0] / us.late[1] - them.late[0] / Math.max(1, them.late[1]) >= 0.1) {
    say("late", "numbers", us.late[0] / us.late[1] + 0.1, { n: us.late[0], of: us.late[1] }, cut(ours.filter((d) => fewer(film, 0, d.t)), 7, 2));
  }

  const swaps = ours.filter((d) => fewer(film, 0, d.t) && answered(all, d));
  if (swaps.length >= 4) say("trade", "numbers", 0.25 + swaps.length / 12, { n: swaps.length }, cut(swaps, 6, 4));
  const bal = balance(film), less = Math.round(bal.fewer), more = Math.round(bal.more);
  if (less - more >= 35) say("less", "numbers", 0.25 + (less - more) / 140, { less, more }, []);
  if (more - less >= 35) say("more", "numbers", 0.25 + (more - less) / 140, { less, more }, [], { good: true });

  // ---- specials
  const mates = u.filter((x) => !x.side), n = mates.length, alone = mates.filter((x) => !x.mates);
  if (n >= 5 && us.solo[0] / n >= 0.6 && us.duo[0] >= 2 && us.duo[1] / us.duo[0] - us.solo[1] / us.solo[0] >= 0.25) say("solo", "special", us.solo[0] / n - us.solo[1] / us.solo[0] + 0.2, { n: us.solo[0], of: n, won: us.duo[1], pairs: us.duo[0] }, cut(alone.filter((x) => x.fight !== "won"), 4, 8));
  if (us.duo[0] >= 4 && us.duo[1] / us.duo[0] >= 0.6) say("duo", "special", 0.3 + us.duo[1] / us.duo[0] / 2, { n: us.duo[1], of: us.duo[0] }, cut(mates.filter((x) => x.mates && x.fight === "won"), 4, 8), { good: true });
  if (us.lost[0] >= 3 && us.lost[0] / us.lost[1] >= 0.3 && us.lost[0] > them.lost[0]) {
    const gone = [0, 1, 2, 3].flatMap((k) => film.ready[k].filter(([, e]) => film.down[k].some(([x]) => Math.abs(x - e) <= 0.6)).map(([, e]) => ({ t: e }))).sort((x, y) => x.t - y.t);
    say("lost", "special", us.lost[0] / us.lost[1] + 0.2, { n: us.lost[0], them: them.lost[0] }, cut(gone, 7, 2));
  }
  if (!us.lost[0] && us.lost[1] >= 8) say("saved", "special", 0.5, { n: us.lost[1] }, [], { good: true });
  const down = mates.filter((x) => x.them - x.us >= 2);
  if (down.length >= 2) say("down", "special", 0.35 + down.length / n, { n: down.length, of: n }, cut(down, 5, 7));
  const outgunned = lost.filter((f) => f.ready[1] - f.ready[0] >= 2);
  if (outgunned.length >= 2 && outgunned.length / lost.length >= 0.4) say("outgunned", "special", 0.3 + outgunned.length / lost.length / 1.5, { n: outgunned.length, of: lost.length }, cut(outgunned, 6, 4));
  const hoard = lost.filter((f) => f.ready[0] >= 2);
  if (hoard.length >= 3 && hoard.length / lost.length >= 0.4) say("hoard", "special", 0.3 + hoard.length / lost.length / 1.6, { n: hoard.length, of: lost.length }, cut(hoard, 7, 3));

  const armed = b.filter((f) => f.us + f.them > 1 && f.ready[0] - f.ready[1] >= 2), taken = armed.filter((f) => f.result === "won");
  if (armed.length >= 3 && taken.length / armed.length >= 0.6) say("armed", "special", 0.25 + taken.length / armed.length / 2, { n: taken.length, of: armed.length }, cut(taken, 6, 6), { good: true });
  const fired = u.length - n;
  if (fired - n >= 5 && fired >= n * 1.35) say("fewerSp", "special", 0.3 + (fired - n) / 25, { us: n, them: fired }, []);
  if (n - fired >= 5 && n >= fired * 1.35) say("moreSp", "special", 0.25 + (n - fired) / 25, { us: n, them: fired }, [], { good: true });
  // Theirs are about for a good part of the match: only what goes well beyond that share says something.
  const flying = u.filter((x) => x.side).map((x) => x.t), air = covered(flying, IN_THE_AIR, len), under = (d) => flying.some((x) => d.t > x && d.t - x <= IN_THE_AIR);
  const hit = ours.filter(under);
  if (hit.length >= 5 && hit.length / ours.length - air >= 0.15) say("hit", "special", 0.2 + (hit.length / ours.length - air) * 1.5, { n: hit.length, of: ours.length }, cut(hit, 7, 2));

  // ---- the objective
  if (counts) {
    const calm = b.filter((f) => f.us + f.them > 1 && f.from > 20 && holder(f.from) === null), gone = calm.filter((f) => f.result === "lost"), had = calm.filter((f) => f.result === "won");
    if (calm.length >= 4 && gone.length / calm.length >= 0.6) say("even", "fight", 0.2 + gone.length / calm.length / 1.5, { n: gone.length, of: calm.length }, cut(gone, 7, 4));
    if (calm.length >= 4 && had.length / calm.length >= 0.6) say("evenWon", "fight", 0.2 + had.length / calm.length / 1.6, { n: had.length, of: calm.length }, cut(had, 7, 4), { good: true });
    const tries = b.filter((f) => holder(f.from) === 1), thin = tries.filter((f) => f.before[0] < 4 && f.result !== "won");
    if (thin.length >= 3 && thin.length / tries.length >= 0.5) say("trickle", "objective", 0.32 + thin.length / tries.length / 1.7, { n: thin.length, of: tries.length }, cut(thin, 7, 4));
    const per = (l) => sum(l, (r) => r.points) / Math.max(1, l.length), pu = Math.round(per(mineRuns)), pt = Math.round(per(theirRuns));
    if (mineRuns.length >= 3 && theirRuns.length >= 2 && pt - pu >= 8) say("brief", "objective", 0.25 + (pt - pu) / 40, { us: pu, them: pt }, cut(mineRuns.filter((r) => r.points <= pu), 2, 6));
    if (theirRuns.length >= 3 && mineRuns.length >= 2 && pu - pt >= 8) say("solid", "objective", 0.25 + (pu - pt) / 40, { us: pu, them: pt }, [], { good: true });
    const stops = [0, ...mineRuns.map((r) => r.to)].map((x, i) => [x, mineRuns[i]?.from ?? len]), dryest = stops.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
    if (dryest[1] - dryest[0] >= 120 && unseen(film, dryest[0], dryest[1]) < 10) say("drought", "objective", 0.1 + (dryest[1] - dryest[0]) / 260, { sec: Math.round(dryest[1] - dryest[0]) }, cut(lost.filter((f) => f.from >= dryest[0] && f.to <= dryest[1] && f.us > 1).slice(0, 5), 7, 3));
    const times = [...new Set([0, ...film.counts.flat().map(([x]) => x), len])].filter((x) => x <= len).sort((x, y) => x - y);
    const front = sum(times.slice(1).map((x, i) => ((left(film, 0, times[i]) ?? 100) < (left(film, 1, times[i]) ?? 100) ? x - times[i] : 0))) / len;
    if (outcome === "loss" && front >= 0.5) say("led", "objective", 0.3 + front / 2, { p: Math.round(front * 100) }, []);
    const wasted = b.filter((f) => f.them - f.us >= 2 && f.gain[0] < 5);
    if (wasted.length >= 2 && wasted.length / us.adv[0] >= 0.5) say("wasted", "objective", wasted.length / us.adv[0] * 0.8 + wasted.length * 0.08, { n: wasted.length, of: us.adv[0] }, cut(wasted, 3, 10));
    if (us.adv[0] >= 3 && us.adv[1] / us.adv[0] >= 0.7) say("conv", "objective", us.adv[1] / us.adv[0] * 0.8, { n: us.adv[1], of: us.adv[0] }, cut(b.filter((f) => f.them - f.us >= 2 && f.gain[0] >= 5), 3, 10), { good: true });
    const worst = [...theirRuns].sort((x, y) => y.points - x.points)[0], best = [...mineRuns].sort((x, y) => y.points - x.points)[0];
    if (worst && worst.points >= 30) say("run", "objective", 0.12 + worst.points / 110, { n: worst.points, sec: Math.round(worst.to - worst.from), us: worst.us, them: worst.them }, cut([{ from: worst.from, to: worst.from }], 12, 10));
    if (best && best.points >= 35) say("push", "objective", 0.1 + best.points / 120, { n: best.points, us: best.us, them: best.them }, cut([{ from: best.from, to: best.from }], 10, 10), { good: true });
    const dry = mineRuns.filter((r) => r.points < 5 && r.us <= r.them);
    if (dry.length >= 3) say("dry", "objective", 0.3 + dry.length * 0.1, { n: dry.length, points: sum(dry, (r) => r.points) }, cut(dry, 5, 6));
    const holding = ours.filter((d) => mineRuns.some((r) => d.t >= r.from - 0.5 && d.t <= r.to + 1));
    if (holding.length >= 4 && holding.length / ours.length - sum(mineRuns, (r) => r.to - r.from + 1.5) / len >= 0.15) say("holding", "objective", 0.15 + holding.length / ours.length, { n: holding.length, of: ours.length }, cut(holding, 7, 3));
    const against = lost.filter((f) => theirRuns.some((r) => f.from >= r.from - 1 && f.from <= r.to + 1)), bare = against.filter((f) => !f.ready[0]);
    if (bare.length >= 3 && bare.length / against.length >= 0.5) say("retake", "objective", 0.3 + bare.length / against.length / 1.6, { n: bare.length, of: against.length }, cut(bare, 6, 4));
    const behind = Math.max(0, ...film.counts.flat().map(([x]) => (left(film, 0, x) ?? 100) - (left(film, 1, x) ?? 100)));
    if (outcome === "win" && behind >= 20) say("comeback", "objective", 0.4 + behind / 80, { n: behind }, [], { good: true });
    const before = len - 30, ahead = (left(film, 0, before) ?? 100) < (left(film, 1, before) ?? 100), late = ours.filter((d) => d.t >= before);
    if (ahead && outcome === "loss" && late.length >= 2) say("final", "objective", 0.9, { n: late.length }, cut(late, 6, 3));
    const swept = wipes(film).filter((w) => w.side === 1).map((w) => ({ t: w.t, gain: (left(film, 0, w.t) ?? 100) - (left(film, 0, Math.min(len, w.t + 15)) ?? 100) })).filter((w) => w.t < len - 15), poor = swept.filter((w) => w.gain < 8);
    if (poor.length) say("wipe", "objective", 0.55 + poor.length * 0.1, { n: Math.round(poor[0].gain) }, cut(poor, 3, 14));
  }

  // ---- fights
  const share = (l) => l.filter((d) => answered(all, d)).length;
  if (ours.length >= 8 && theirs.length >= 4) {
    const x = share(ours), y = share(theirs), p = x / ours.length, q = y / theirs.length;
    if (p <= 0.4 && q - p >= 0.2) say("untraded", "fight", 0.4 + (q - p), { n: ours.length - x, of: ours.length }, cut(ours.filter((d) => !answered(all, d)).slice(0, 8), 6, 4));
    if (p >= 0.5 && p - q >= 0.15) say("traded", "fight", 0.3 + p / 2, { n: x, of: ours.length }, [], { good: true });
  }
  // The first of yours to fall in the fights you lose. Whoever opens does it more often than whoever stays behind.
  const falls = lost.map((f) => ({ f, d: f.list.find((x) => !x.side) })).filter((x) => x.f.us > 1), one4 = [0, 1, 2, 3].map((k) => {
    const l = falls.filter((x) => x.d.k === k);
    return { k, l, odd: chance(l.length, falls.length, FALLS_FIRST[roleAt(k)] ?? 0.25) };
  }).filter((x) => x.l.length >= 2).sort((x, y) => x.odd - y.odd)[0];
  const back = !!one4 && roleAt(one4.k) === "back";
  if (one4 && (back ? one4.odd <= 0.07 : one4.l.length >= 3 && one4.odd <= 0.035)) {
    say(back ? "backFirst" : "opener", "fight", (back ? 0.35 : 0.2) + one4.l.length / falls.length / 1.5, { ord: /** @type {number} */ (film.who[one4.k]), n: one4.l.length, of: falls.length }, cut(one4.l.map((x) => x.d), 7, 4), { role: roleAt(one4.k) });
  }
  // Whoever opens has nobody close enough to answer for them.
  const entries = ours.filter((x) => roleAt(x.k) === "aggro"), bare1 = entries.filter((x) => !answered(all, x));
  if (entries.length >= 6 && bare1.length / entries.length >= 0.7) say("follow", "fight", 0.2 + bare1.length / entries.length / 1.7, { n: bare1.length, of: entries.length }, cut(bare1.slice(0, 8), 6, 4));
  const twos = ours.filter((d, i) => i && d.t - ours[i - 1].t <= 1.5 && (i < 2 || ours[i - 1].t - ours[i - 2].t > 1.5));
  if (twos.length >= 4 || (twos.length === 3 && ours.length <= 12)) say("bunch", "fight", 0.2 + twos.length / 12, { n: twos.length }, cut(twos, 7, 2));
  if (b[0]?.result === "lost" && b[0].from < 50 && b[0].us >= 2) say("start", "fight", 0.38, { n: b[0].us, them: b[0].them }, cut([b[0]], 8, 5));

  // ---- one player
  const k = placeOf(film, who);
  if (k !== null && k < 4) {
    const role = roleAt(k), lean = LEAN[role] ?? {}, eyes = film.eyes, kills = eyes?.kills ?? [];
    const one = (id, theme, weight, v, parts, o = {}) => lean[id] !== 0 && say(id, theme, weight * (lean[id] ?? 1), v, parts, { who: "you", role, ...o });
    const d = deathsOf(film, who), nd = d.length;
    // Next to everybody met in the same role, for a match as long.
    const norm = role && team.norms?.[role], st = seat(k), usual = (x) => Math.round((norm[x] * len) / 6) / 10;
    if (norm && st && len >= 150) {
      const m = usual("deaths"), kl = usual("kills"), s = usual("specials"), hits = st.kills ?? kl, sp1 = st.specials ?? s;
      if (nd - m >= 2.5 && nd >= m * 1.4) one("normDeaths", "numbers", 0.3 + (nd / m - 1) / 2, { n: nd, m }, cut(d, 7, 2));
      if (m - nd >= 2 && nd <= m * 0.6) one("normSafe", "numbers", 0.35 + (1 - nd / m) / 2, { n: nd, m }, [], { good: true });
      if (hits - kl >= 3 && hits >= kl * 1.4) one("normKills", "fight", 0.3 + (hits / kl - 1) / 2, { n: hits, m: kl }, [], { good: true });
      if ((role === "aggro" || role === "mid") && kl - hits >= 3 && hits <= kl * 0.6) one("normQuiet", "fight", 0.3 + (1 - hits / kl) / 2, { n: hits, m: kl }, []);
      if (s - sp1 >= 1.5 && sp1 <= s * 0.65) one("normSp", "special", (role === "support" ? 0.45 : 0.25) + (1 - sp1 / s) / 2, { n: sp1, m: s }, []);
      if (sp1 - s >= 1.5 && sp1 >= s * 1.35) one("normSpGood", "special", 0.25 + (sp1 / s - 1) / 2, { n: sp1, m: s }, [], { good: true });
    }
    if (role === "aggro") {
      const ent = b.filter((f) => f.opener === k && f.us + f.them > 1), bare2 = ent.filter((f) => !answered(all, f.list[0]));
      if (bare2.length >= 3 && bare2.length / ent.length >= 0.6) one("entry", "fight", 0.3 + bare2.length / ent.length / 2, { n: bare2.length, of: ent.length }, cut(bare2, 7, 4));
    }
    const again = d.filter((x, i) => i && x.t - d[i - 1].back <= 12);
    if (again.length >= 3 || (again.length === 2 && nd <= 5)) one("again", "numbers", 0.35 + again.length / nd, { n: again.length, of: nd }, cut(again, 10, 2));
    const picked = d.filter((x) => !all.some((y) => y.t !== x.t && Math.abs(y.t - x.t) <= 6));
    if (picked.length >= 3 && picked.length / nd >= 0.4) one("picked", "fight", 0.35 + picked.length / nd / 1.3, { n: picked.length, of: nd }, cut(picked, 8, 2));
    const out1 = d.filter((x) => x.us < x.them);
    if (out1.length >= 3 && out1.length / nd >= 0.5) one("alone", "numbers", 0.25 + out1.length / nd / 1.2, { n: out1.length, of: nd }, cut(out1, 8, 2));
    const paid = kills.filter(([x]) => d.some((y) => y.t > x && y.t - x <= 5));
    if (paid.length >= 2 && paid.length / kills.length >= 0.35) one("paid", "fight", 0.3 + paid.length / kills.length / 1.2, { n: paid.length, of: kills.length }, cut(paid.map(([x]) => ({ t: x })), 5, 6));
    const full = d.filter((x) => !x.special).map((x) => ({ t: x.t, g: gaugeAt(film, x.t - 0.3) })).filter((x) => x.g !== null), g = full.length ? sum(full, (x) => x.g) / full.length : 0;
    if (full.length >= 3 && g >= 55) one("gauge", "special", 0.1 + g / 100, { n: Math.round(g) }, cut(full.filter((x) => x.g >= 55), 8, 2));
    const mine6 = d.filter(under);
    if (mine6.length >= 3 && mine6.length / nd - air >= 0.25) one("hitYou", "special", 0.15 + mine6.length / nd - air, { n: mine6.length, of: nd }, cut(mine6, 7, 2));
    const others = [0, 1, 2, 3].filter((i) => i !== k && film.who[i] !== null).map((i) => film.down[i].length), avg = others.length ? sum(others) / others.length : 0;
    if (outcome === "loss" && avg >= 7 && nd <= avg * 0.55) one("front", "numbers", 0.3 + (1 - nd / avg) / 3, { n: nd, m: Math.round(avg) }, cut(ours.filter((x) => x.k !== k && !answered(all, x)).slice(0, 6), 6, 3));
    if (nd && all[0]?.t === d[0].t && all[0].k === k && d[0].t <= 45) one("early", "fight", 0.36, { sec: Math.round(d[0].t) }, cut([d[0]], 10, 3));
    if (len >= 240 && nd && d.at(-1).t < len - 60) one("closing", "numbers", 0.28, {}, [], { good: true });
    const fell = eyes ? ours.filter((x) => x.k !== k && seenAt(eyes, x.t)) : [], cover = fell.filter((x) => kills.some(([y]) => y > x.t - 1 && y <= x.t + 4));
    if (fell.length >= 8 && cover.length / fell.length >= 0.3) one("cover", "fight", 0.3 + cover.length / fell.length, { n: cover.length, of: fell.length }, cut(cover, 4, 5), { good: true });
    if (fell.length >= 12 && !cover.length) one("uncover", "fight", 0.42, { of: fell.length }, cut(fell.slice(0, 6), 5, 5));
    const denied = kills.filter(([x, y]) => y !== null && film.ready[y].some(([, e]) => Math.abs(e - x) <= 0.8));
    if (denied.length >= 2) one("deny", "special", 0.3 + denied.length / 10, { n: denied.length }, cut(denied.map(([x]) => ({ t: x })), 5, 3), { good: true });
    const sp = specials(film, k), used = u.filter((x) => x.k === k), told = used.filter((x) => x.fight === "won" || x.fight === "lost"), won = told.filter((x) => x.fight === "won");
    if (sp.held.length >= 3 && sp.avg >= 16) one("kept", "special", 0.2 + sp.avg / 50, { sec: Math.round(sp.avg) }, cut(used.filter((x) => x.held >= 16), 6, 6));
    const follow = eyes ? used.map((x) => kills.filter(([y]) => y >= x.t && y - x.t <= 8).length) : [], got = sum(follow);
    if (used.length >= 3 && got >= used.length) one("after", "special", 0.3 + got / used.length / 5, { n: got, of: used.length }, cut(used.filter((_, i) => follow[i]), 2, 9), { good: true });
    if (told.length >= 3 && won.length <= (told.length > 4 ? 1 : 0)) one("useless", "special", 0.65 - won.length / told.length, { n: told.length - won.length, of: told.length }, cut(told.filter((x) => x.fight === "lost"), 5, 8));
    if (told.length >= 4 && won.length / told.length >= 0.65) one("useful", "special", 0.25 + won.length / told.length / 2, { n: won.length, of: told.length }, cut(won, 5, 8), { good: true });
    const lives = [...d.map((x, i) => [i ? d[i - 1].back : 0, x.t]), [d.at(-1)?.back ?? 0, len]].sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0], life = lives[1] - lives[0];
    if (life >= 120 && nd) one("life", "numbers", 0.2 + life / 250, { sec: Math.round(life) }, [], { good: true });
    if (len >= 240 && nd <= 2) one("safe", "numbers", 0.6 - nd * 0.08, { n: nd }, [], { good: true });
    const row = streaks(film).sort((x, y) => y.who.length - x.who.length)[0];
    if (row && row.who.length >= 3) one("streak", "fight", 0.2 + row.who.length / 8, { n: row.who.length }, cut([row], 5, 3), { good: true });
    const opens = b.filter((f) => f.list[0].side === 1 && f.us + f.them > 1 && kills.some(([x, y]) => y === f.opener && Math.abs(x - f.from) <= 1));
    if (opens.length >= 3) one("opens", "fight", 0.25 + opens.length / 12, { n: opens.length }, cut(opens, 6, 4), { good: true });
  }
  return out.sort((x, y) => y.weight - x.weight);
}
/** Whether the recording shows the player's eyes at that time: another player's view often covers a part of the match only. */
const seenAt = (eyes, t) => !eyes.cover || eyes.cover.some(([a, b]) => t >= a && t <= b);
function fewer(film, side, t) {
  const b = Math.max(0, t - 0.15);
  return alive(film, side, b) < alive(film, 1 - side, b);
}

/** The same film from the other side: their faults are then found the way yours are. @param {import("./facts.js").Film} film @returns {import("./facts.js").Film} */
export function flip(film) {
  const turn = (l) => [...l.slice(4), ...l.slice(0, 4)], swap = (l) => (l ? [l[1], l[0]] : l);
  return { ...film, who: turn(film.who), sure: swap(film.sure), down: turn(film.down), ready: turn(film.ready), counts: swap(film.counts), hold: swap(film.hold), ink: swap(film.ink), eyes: null,
    ...(film.line ? { line: film.line.map(([t, v]) => /** @type {[number, number]} */ ([t, -v])) } : {}), ...(film.carry ? { carry: film.carry.map(([a, b, k]) => /** @type {[number, number, number]} */ ([a, b, (k + 4) % 8])) } : {}), ...(film.charge ? { charge: turn(film.charge) } : {}),
    ...(film.by ? { by: film.by.map(([t, a, b]) => /** @type {[number, number, number | null]} */ ([t, (a + 4) % 8, b === null ? null : (b + 4) % 8])) } : {}) };
}
/** What makes one of theirs the player to look for first. */
const TARGET = { picked: 1, again: 1, normDeaths: 1, alone: 0.9, hitYou: 0.9 };
/** What to make use of on the other side: how they play together, and whom to look for. @param {import("./facts.js").Film} film @param {string} outcome @param {Parameters<typeof findings>[3]} [team] */
export function against(film, outcome, team) {
  const f = flip(film), theirs = outcome === "win" ? "loss" : outcome === "loss" ? "win" : outcome;
  const all = findings(f, -1, theirs, team).filter((x) => !x.good && x.id !== "run");
  const who = f.who.slice(0, 4).flatMap((ord) => (ord === null ? [] : findings(f, ord, theirs, team).filter((x) => x.who === "you" && TARGET[x.id]).slice(0, 1).map((x) => ({ ...x, ord, weight: x.weight * TARGET[x.id] }))));
  return { ...pick(all), who: who.sort((a, b) => b.weight - a.weight)[0] ?? null };
}

/**
 * The fights by who held the objective when they began: theirs to stop (retake), nobody's (even), yours to keep (hold), each as won, lost,
 * even; and the takes of each side: how many, their points, their seconds. null without both counters. @param {import("./facts.js").Film} film
 */
export function phases(film) {
  if (!film.counts?.[0] || !film.counts?.[1]) return null;
  const r = [runs(film, 0), runs(film, 1)], on = (s, t) => r[s].some((x) => t >= x.from - 1 && t <= x.to + 1), out = { retake: [0, 0, 0], even: [0, 0, 0], hold: [0, 0, 0] };
  for (const f of fights(film)) {
    if (f.us + f.them < 2) continue;
    out[on(0, f.from) ? "hold" : on(1, f.from) ? "retake" : "even"][f.result === "won" ? 0 : f.result === "lost" ? 1 : 2]++;
  }
  return { ...out, takes: r.map((l) => [l.length, sum(l, (x) => x.points), Math.round(sum(l, (x) => x.to - x.from + 1))]) };
}

/** The few worth saying: never two on the same theme, what to work on first, then what went well. @param {Finding[]} all */
export function pick(all, bad = 3, good = 2) {
  const take = (list, n) => {
    const seen = new Set(), out = [];
    for (const f of list) {
      if (seen.has(f.theme) || out.length >= n) continue;
      seen.add(f.theme);
      out.push(f);
    }
    return out;
  };
  const work = take(all.filter((f) => !f.good), bad), well = take(all.filter((f) => f.good), good);
  return { work, well, rest: all.filter((f) => !work.includes(f) && !well.includes(f)) };
}

/** Which of its wordings a piece of advice takes: always the same for one match, another one for the next. @param {string} key @param {string} id @param {number} n */
export function wording(key, id, n) {
  let x = 7;
  for (const c of key + id) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x % n;
}
