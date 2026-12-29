// From what the pictures show to a film that can be trusted (1.9.5). SplatNet tells, for each of the eight players, how many times
// they were splatted and which weapon they held: it says who is who on the strip, and whether the pictures were read right. What
// does not agree is told, never hidden. Times become seconds from the start of the match.

import { victims, whoseEyes } from "./eyes.js";

/** Seconds at either end of a match that may be missing without a word. */
const LATE = 4;
/** The clock starts at three minutes in Turf War, at five in the ranked modes. */
export const lengthOf = (rule) => (rule === "turf" ? 180 : 300);
const r1 = (x) => Math.round(x * 10) / 10;

function* orders(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  yield [...a];
  const c = new Array(n).fill(0);
  for (let i = 0; i < n;) {
    if (c[i] < i) {
      const k = i % 2 ? c[i] : 0;
      [a[k], a[i]] = [a[i], a[k]];
      yield [...a];
      c[i]++;
      i = 0;
    } else c[i++] = 0;
  }
}

/**
 * The places of one side given to its players. `sure` is false when another order would fit as well.
 * @param {number[]} seen deaths read per place
 * @param {{ deaths: number | null }[]} players
 * @param {((place: number, player: number) => number | null) | null} [like] how much the icon looks like the player's weapon, 0 to 1
 */
export function givePlaces(seen, players, like) {
  const n = Math.max(seen.length, players.length);
  const cost = (k, p) => {
    if (!players[p]) return seen[k] ? 3 : 0;
    const l = like?.(k, p);
    return 1.1 * Math.min(Math.abs((seen[k] ?? 0) - (players[p].deaths ?? 0)), 4) - (l == null ? 0 : 6 * l);
  };
  let best = null, second = Infinity;
  for (const o of orders(n)) {
    let c = 0;
    for (let k = 0; k < n; k++) c += cost(k, o[k]);
    // Two players with the same weapon and the same deaths: their order changes nothing that can be checked.
    if (!best || c < best.c) {
      second = best ? best.c : Infinity;
      best = { c, o };
    } else if (c < second) second = c;
  }
  return { who: best.o.map((p) => (players[p] ? p : null)), sure: second - best.c > 0.25 };
}

/**
 * @param {any} raw what the tracker gives; times count from the clock's 0:00
 * @param {{ rule: string, duration: number, players: { ord: number, team: string, deaths: number | null, kills?: number | null, isSelf?: boolean }[] }} match
 * @param {((place: number, player: any) => number | null) | null} like how much the icon at a place (0 to 7) looks like the player's weapon, 0 to 1
 * @param {boolean} anySide the picture may be seen from the other team
 */
export function settle(raw, match, like = null, anySide = false) {
  if (anySide) {
    // The game's replay through the eyes of one of theirs: their team is then on the left.
    const turn = (l) => [...l.slice(4), ...l.slice(0, 4)], pair = (l) => [l[1], l[0]], a = settle(raw, match, like);
    const b = settle({ ...raw, down: turn(raw.down), ready: turn(raw.ready), counts: pair(raw.counts), hold: pair(raw.hold), ink: pair(raw.ink), art: raw.art ? turn(raw.art) : raw.art,
      charge: raw.charge ? turn(raw.charge) : null, line: raw.line?.map(([t, v]) => [t, -v]), carry: raw.carry?.map(([x, y, k]) => [x, y, (k + 4) % 8]) }, match, like && ((k, p) => like((k + 4) % 8, p)));
    return a && b && b.check.off < a.check.off - 2 ? b : a;
  }
  const L = lengthOf(match.rule), len = match.duration, us = match.players.filter((p) => p.team === "us"), them = match.players.filter((p) => p.team === "them");
  if (us.length > 4 || them.length > 4 || !us.length) return null;
  const T = (t) => r1(Math.min(Math.max(t + L, 0), len)), inside = (l) => l.filter(([a, b]) => a + L < len - 0.2 && b + L > 0.2).map(([a, b]) => [T(a), T(b)]);
  const down = raw.down.map(inside), ready = raw.ready.map(inside);
  const seenFrom = Math.max(raw.from + L, 0), seenTo = Math.min(raw.to + L, len), holes = inside(raw.blind).filter(([a, b]) => b - a > 1.5);
  const covered = Math.max(0, seenTo - seenFrom - holes.reduce((n, [a, b]) => n + b - a, 0)) / Math.max(len, 1);
  // Before the first picture and after the last one, nobody saw anything either.
  if (seenFrom > LATE) holes.unshift([0, r1(seenFrom)]);
  if (len - seenTo > LATE) holes.push([r1(seenTo), len]);
  const side = (from, list) => givePlaces([0, 1, 2, 3].map((k) => down[from + k].length), list, like && ((k, p) => like(from + k, list[p])));
  const a = side(0, us), b = side(4, them), eyes = eyesOf();
  // The gauge says which icon is the player's: it settles two teammates with the same weapon and as many deaths.
  const mine = us.findIndex((p) => p.isSelf), seenAt = a.who.indexOf(mine), told = eyes ? whoseEyes({ ready, down }, eyes, [[seenFrom, seenTo]]) : null;
  if (mine >= 0 && told !== null && told < 4 && told !== seenAt && Math.abs(down[told].length - (us[mine].deaths ?? 0)) <= Math.abs(down[seenAt].length - (us[mine].deaths ?? 0))) {
    [a.who[told], a.who[seenAt]] = [a.who[seenAt], a.who[told]];
  }
  if (told !== null && a.who[told] === mine) a.sure = true;
  const who = [...a.who.map((p) => (p === null ? null : us[p].ord)), ...b.who.map((p) => (p === null ? null : them[p].ord))];
  const real = who.map((o) => match.players.find((p) => p.ord === o)?.deaths ?? null);
  let of = 0, off = 0, seen = 0;
  real.forEach((d, k) => {
    if (d === null) return;
    of += d;
    seen += Math.min(d, down[k].length);
    off += Math.abs(d - down[k].length);
  });
  const step = (c) => {
    if (!c) return null;
    const out = c.map(([t, n]) => [T(t), n]).filter(([t], i, all) => i === all.length - 1 || all[i + 1][0] !== t);
    if (!(out.length > 1 || (out[0] && out[0][1] < 100))) return null;
    // Every counter starts at 100, even when the first number read came later.
    return out[0][1] < 100 && raw.from + L < 10 ? [[0, 100], ...out.map(([t, n]) => [Math.max(t, 0.1), n])] : out;
  };
  const counts = raw.counts.map(step);
  function eyesOf() {
    const e = raw.eyes;
    return e && (e.gauge.length || e.kills.length) ? { gauge: e.gauge.map(([t, v]) => [T(t), v]).filter(([t], i, l) => i === l.length - 1 || l[i + 1][0] !== t), ready: inside(e.ready), kills: e.kills.filter((t) => t + L > -0.5 && t + L < len + 1.5).map(T) } : null;
  }
  const during = (l) => l.filter(([t]) => t + L >= -0.2 && t + L <= len + 0.2).map(([t, n]) => [T(t), n]);
  // Where the objective is, who carries it, and the special gauges when the game wrote them: only what was seen.
  const line = during(raw.line ?? []), carry = (raw.carry ?? []).flatMap(([x, y, k]) => inside([[x, y]]).map((s) => [...s, k])), charge = raw.charge?.map(during);
  const kills = eyes ? victims(eyes.kills, down, 0) : [], me = eyes ? us[mine]?.kills ?? null : null;
  return {
    eyes: eyes ? { gauge: eyes.gauge, kills } : null, v: 1, len, who, sure: [a.sure, b.sure], down, ready, counts: counts[0] || counts[1] ? counts : null, hold: raw.hold.map(inside), blind: holes, ink: raw.ink,
    ...(line.length > 3 ? { line } : {}), ...(carry.length ? { carry } : {}), ...(charge?.some((l) => l.length) ? { charge } : {}),
    check: { seen, of, off, covered: Math.round(covered * 100) / 100, ...(me !== null ? { kills: [kills.length, me] } : {}) },
  };
}

/** Every death where SplatNet says it is, but only part of the match was in the recording. */
export const partly = (film) => film.check.covered < 0.85 && film.check.off <= Math.max(2, film.check.of * 0.12);
/** Good enough to talk about: nearly all the match seen, and nearly every death where SplatNet says it is. */
export const trusted = (film) => film.check.covered >= 0.85 && film.check.off <= Math.max(2, film.check.of * 0.12);

/**
 * What was read, as a match of the history: its film when it had none or gains something, and this recording as one more view of it.
 * @param {{ raw: any, like: any[], turf: boolean, segs: number[][] }} r @param {any} d what /api/film/<match> gives @param {string} id the recording's
 */
export function asKnown(r, d, id) {
  const film = d.film ?? settle({ ...r.raw, eyes: null }, d, (k, p) => r.like[k]?.[p.weaponId] ?? null, true);
  if (!film) return null;
  const e = r.raw.eyes, L = r.turf ? 180 : 300, T = (t) => Math.max(0, t + L), ready = (e?.ready ?? []).map((x) => x.map(T)), gauge = (e?.gauge ?? []).map(([t, v]) => [T(t), v]);
  const place = whoseEyes(film, { ready, gauge }, [[0, d.duration]]), side = place === null || place < 4 ? 0 : 1, who = place === null ? null : film.who[place];
  const eyes = { gauge, kills: victims((e?.kills ?? []).map(T), film.down, side) };
  // Through the player's own eyes, the gauge and the splats are part of the match: they stay with it even when the file is in no folder, and go into a film that had none (1.9.7).
  const own = who !== null && !film.eyes && d.players.find((p) => p.isSelf)?.ord === who;
  return { film: own ? { ...film, eyes } : d.film ? null : film, view: { id, who, segs: r.segs, eyes } };
}
