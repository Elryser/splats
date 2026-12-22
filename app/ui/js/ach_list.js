// The achievements as lists (1.9): the ones about to fall, the latest ones, what is missing. Pure, so it is tested
// (tests/ui_achievements_test.ts); ach_badge.js draws a badge, views/achievements.js the page.
export const TIERS = ["b", "a", "o", "d"];
export const FAMILIES = ["feats", "x", "anarchy", "places", "sessions", "team", "revenge", "more", "secret"];

/** The next step of each line, the furthest along first. The secret ones and what has not begun stay out. */
export function nearest(items, max) {
  const lines = new Set(), next = [];
  for (const a of items) {
    if (a.done || a.fam === "secret" || lines.has(a.line)) continue;
    lines.add(a.line);
    if (a.pct > 0) next.push(a);
  }
  return next.map((a, i) => ({ a, i })).sort((x, y) => y.a.pct - x.a.pct || TIERS.indexOf(x.a.tier) - TIERS.indexOf(y.a.tier) || x.i - y.i).slice(0, max).map((x) => x.a);
}

/** The last ones unlocked; those from before SPLATS, whose day is unknown, come after, the rarest first. */
export const latest = (items, max) =>
  items.filter((a) => a.done).sort((x, y) => (y.at ?? "").localeCompare(x.at ?? "") || TIERS.indexOf(y.tier) - TIERS.indexOf(x.tier)).slice(0, max);

/** Steps behind the next one of their line: they wait, and are drawn dimmer. */
export function waiting(items) {
  const open = new Set(), out = new Set();
  for (const a of items) {
    if (a.done || a.fam === "secret") continue;
    if (open.has(a.line)) out.add(a.id);
    open.add(a.line);
  }
  return out;
}

/** { value, max, left } to show, or null for a deed done in one go. */
export function progressOf(a) {
  if (a.done || a.max <= 1 && a.value % 1 === 0) return null;
  const dec = (v) => Math.round(v * 10) / 10;
  return { value: dec(a.value), max: a.max, left: dec(a.max - a.value) };
}
