// The studio's page (1.6): what it works out by itself. Pure, for the tests; the page is views/studio.js.

/** "1:02:03" from a time of the video in ms. YouTube reads it as is. */
export function stamp(ms) {
  const s = Math.floor(ms / 1000), two = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** YouTube refuses chapters shorter than this. */
const APART = 10;
/** One line per chapter. Too close to the one before, it is left out; the plain "start" gives its place to a map. */
export function chapterLines(list, label) {
  const out = [];
  for (const c of [...list].sort((a, b) => a.ms - b.ms)) {
    const s = Math.floor(c.ms / 1000), last = out.at(-1);
    if (!last || s - last.s >= APART) out.push({ s, kind: c.kind, line: `${stamp(c.ms)} ${label(c)}` });
    else if (last.kind === "start" && c.kind === "map") Object.assign(last, { kind: "map", line: `${stamp(last.s * 1000)} ${label(c)}` });
  }
  return out.map((x) => x.line);
}

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function lab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** Two team colours a viewer would mix up. */
export function tooClose(a, b) {
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 0.16;
}
/** Too dark to be read on SPLATS's dark panels. */
export const tooDark = (c) => lab(c)[0] < 0.42;

/**
 * The maps of a set drawn from the tournament's own list ("rule|stage"): the rules in their usual turn, no map twice
 * while another one is left.
 */
export function drawMaps(pool, bo, rules, random = Math.random) {
  const left = new Map(rules.map((r) => [r, pool.filter((k) => k.startsWith(`${r}|`)).map((k) => k.slice(r.length + 1))]));
  const turn = rules.filter((r) => left.get(r).length), used = new Set(), out = [];
  if (!turn.length) return out;
  const from = Math.floor(random() * turn.length);
  for (let i = 0; i < bo; i++) {
    const rule = turn[(from + i) % turn.length], all = left.get(rule);
    const fresh = all.filter((s) => !used.has(s) && !out.some((g) => g.rule === rule && g.stageId === s)), list = fresh.length ? fresh : all;
    const stageId = list[Math.floor(random() * list.length)];
    used.add(stageId);
    out.push({ rule, stageId });
  }
  return out;
}

/** The maps to choose from for a rule: the tournament's own first, when it has some for this rule (1.7). */
export function mapGroups(stages, pool, rule) {
  const own = new Set(pool.filter((k) => k.startsWith(`${rule}|`)).map((k) => k.slice(rule.length + 1)));
  const inPool = stages.filter((s) => own.has(s.id));
  return { pool: inPool, rest: inPool.length ? stages.filter((s) => !own.has(s.id)) : stages };
}
/** The next map with nothing chosen, after this one then from the start; null when they are all set. */
export function nextGame(games, i) {
  for (let k = 1; k < games.length; k++) {
    const n = (i + k) % games.length;
    if (!games[n].stageId && !games[n].winner) return n;
  }
  return null;
}
/** The rule a tournament would play next: the one after the last map's, in their usual turn. */
export function turnRule(games, i, rules) {
  const before = games.slice(0, i).findLast((g) => rules.includes(g.rule));
  return before ? rules[(rules.indexOf(before.rule) + 1) % rules.length] : rules[0];
}
