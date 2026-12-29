// What OBS's screen shows (1.6), decided from the engine's answer: pure, so that it can be tested. The drawing is in
// onair.js.

/** The layers on for a show; `part` keeps a single one (?part=score), `preview` ignores that the show is off air. */
export function layers(d, { part = null, preview = false } = {}) {
  const on = d.onAir || preview, live = d.scene === "live" || d.replay;
  // A drawing of the player's own for the whole screen in play holds the score and the casters itself (1.9.7).
  const frame = live && !!d.skin?.parts[d.kind === "solo" ? "solo" : "live"];
  // The gear is a card of its own, in the same corner.
  const build = !!d.build && d.card?.id === "build";
  const all = d.kind === "solo"
    ? { frame, bar: live && !frame && ["session", "xp", "last", "goal"].some((k) => d.look[k]), // In a corner, and never on a message: the next match may have started when SplatNet sends this one.
      pop: live && !!d.solo?.pop && d.look.pop && !d.card, ach: live && !!d.solo?.ach && d.look.ach, card: !!d.card && !build, build, full: !live }
    : { frame, score: live && !frame && d.look.score, casters: live && !frame && d.look.casters && d.casters.length > 0, card: !!d.card && !build, build, full: !live };
  const out = { frame: false, score: false, casters: false, card: false, full: false, bar: false, pop: false, ach: false, build: false, replay: !!d.replay, ...all };
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, on && v && (!part || part === k)]));
}

/** The casters and the stat keep clear of the score: never the same corner. "sides" takes both corners of its edge. */
export function corners(place, style = "block") {
  if (style === "sides") {
    const top = place[0] !== "b";
    return { score: top ? "t" : "b", casters: top ? "bl" : "tl", card: top ? "br" : "tr", pop: top ? "br" : "tr", build: top ? "br" : "tr" };
  }
  const card = place === "br" ? "tr" : "br";
  return { score: place, casters: place === "bl" ? "tl" : "bl", card, pop: card, build: card };
}

/**
 * The game keeps its top edge: the players and the clock (to 120 px of the 1080), the special gauge on the right (216),
 * the counts of the two teams and their penalties under the clock (262). What opens in a top corner goes under them all,
 * in play only. null: where the CSS puts it.
 */
export const topOf = (at, layer, live) => (live && at?.[0] === "t" && ["card", "build", "pop", "bar"].includes(layer) ? 264 : null);

/** What the look tab can show without going on air (1.7), and how each one is made from the show. */
export const VIEWS = { set: ["live", "say", "intro", "start", "teams", "between", "pause", "end", "hide"], solo: ["live", "pop", "ach", "build", "start", "pause", "end", "hide"] };
export function viewed(d, view, now) {
  if (!VIEWS[d.kind].includes(view)) return d;
  const scene = ["say", "intro", "pop", "ach", "build"].includes(view) ? "live" : view;
  return {
    ...d, scene, replay: false, card: view === "say" ? d.say ?? null : view === "build" ? { id: "build" } : null, intro: view === "intro",
    until: ["start", "between", "pause"].includes(scene) ? d.until ?? new Date(now + 5 * 60_000).toISOString() : null,
    ...(d.solo ? { solo: { ...d.solo, pop: view === "pop" ? d.solo.pop : null, ach: view === "ach" ? d.solo.ach : null } } : {}),
  };
}

/** "4:05", "1:02:03"; null once the time has passed. */
export function countdown(until, now) {
  const left = Math.ceil((Date.parse(until ?? "") - now) / 1000);
  if (!(left > 0)) return null;
  const [hh, mm, ss] = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60], two = (n) => String(n).padStart(2, "0");
  return hh ? `${hh}:${two(mm)}:${two(ss)}` : `${mm}:${two(ss)}`;
}

/** The columns of the players' table: what nobody knows yet is left out, the splats and the assists of a match read on the picture (1.9.7). */
export const known = (table) => ["kills", "assists", "deaths", "specials"].filter((c) => [...table.a, ...table.b].some((p) => p[c].v !== null));

/** The width of a sentence, in characters: one, two or three even lines, and nothing empty beside them. */
export function sayWidth(text) {
  const n = [...String(text)].length, lines = n <= 30 ? 1 : n <= 76 ? 2 : n <= 120 ? 3 : 4;
  return lines === 1 ? null : Math.min(40, Math.ceil(n / lines) + 3);
}

/** The line above everything between two maps and at the end. */
export function headline(d) {
  const { a, b, winner } = d, [x, y] = a.score >= b.score ? [a, b] : [b, a];
  if (winner) return { key: "wins", vars: { team: d[winner].name, x: x.score, y: y.score } };
  if (a.score === b.score) return { key: a.score ? "tied" : "versus", vars: { a: a.name, b: b.name, x: a.score, y: b.score } };
  return { key: "leads", vars: { team: x.name, x: x.score, y: y.score } };
}

/** A team without a logo: its own tag when it is short, else the first letters of its words. */
export function tagOf(name) {
  const words = String(name ?? "").split(/[\s_-]+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")).filter(Boolean);
  if (!words.length) return "?";
  if (words.length > 1) return words.slice(0, 3).map((w) => [...w][0]).join("").toUpperCase();
  const w = [...words[0]];
  return (w.length <= 4 ? w : w.slice(0, 3)).join("").toUpperCase();
}

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** White on a team's colour when it can be read (large text), else nearly black. */
export const inkOn = (hex) => (1.05 / (lum(hex) + 0.05) >= 3.2 ? "#FFFFFF" : "#0D0D0F");

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** `k` of a colour in another one. Worked out here and not in the CSS: OBS before 31 has the browser of 2022, which
 * does not know color-mix and would drop the whole background (1.7, tests/ui_onair_test.ts). */
export const mix = (a, b, k) => `#${rgb(a).map((x, i) => Math.round(x * k + rgb(b)[i] * (1 - k)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
export const glow = (hex, k) => `rgba(${rgb(hex).join(", ")}, ${k})`;
/** Everything the screens need of a team's colour. */
export const paint = (s) => ({ "--c": s.color, "--ink": inkOn(s.color), "--c-dark": mix(s.color, "#000000", 0.74), "--c-low": mix(s.color, "#101014", 0.34) });
