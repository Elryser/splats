// What OBS's screen shows (1.6), decided from the engine's answer: pure, so that it can be tested. The drawing is in
// onair.js.

/** The layers on for a show; `part` keeps a single one (?part=score), `preview` ignores that the show is off air. */
export function layers(d, { part = null, preview = false } = {}) {
  const on = d.onAir || preview, live = d.scene === "live" || d.replay;
  const all = d.kind === "solo"
    ? { bar: live && ["session", "xp", "last", "goal"].some((k) => d.look[k]), // In a corner, and never on a message: the next match may have started when SplatNet sends this one.
      pop: live && !!d.solo?.pop && d.look.pop && !d.card, card: !!d.card, full: !live }
    : { score: live && d.look.score, casters: live && d.look.casters && d.casters.length > 0, card: !!d.card, full: !live };
  const out = { score: false, casters: false, card: false, full: false, bar: false, pop: false, replay: !!d.replay, ...all };
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, on && v && (!part || part === k)]));
}

/** The casters and the stat keep clear of the score: never the same corner. */
export function corners(place) {
  const card = place === "br" ? "tr" : "br";
  return { score: place, casters: place === "bl" ? "tl" : "bl", card, pop: card };
}

/** "4:05", "1:02:03"; null once the time has passed. */
export function countdown(until, now) {
  const left = Math.ceil((Date.parse(until ?? "") - now) / 1000);
  if (!(left > 0)) return null;
  const [hh, mm, ss] = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60], two = (n) => String(n).padStart(2, "0");
  return hh ? `${hh}:${two(mm)}:${two(ss)}` : `${mm}:${two(ss)}`;
}

/** The line above everything between two maps and at the end. */
export function headline(d) {
  const { a, b, winner } = d, [x, y] = a.score >= b.score ? [a, b] : [b, a];
  if (winner) return { key: "wins", vars: { team: d[winner].name, x: x.score, y: y.score } };
  if (a.score === b.score) return { key: a.score ? "tied" : "versus", vars: { a: a.name, b: b.name, x: a.score, y: b.score } };
  return { key: "leads", vars: { team: x.name, x: x.score, y: y.score } };
}
