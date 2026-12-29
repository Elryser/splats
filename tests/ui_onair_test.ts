import { assertEquals } from "./_assert.ts";
import { corners, countdown, glow, headline, inkOn, layers, mix, paint, sayWidth, tagOf, topOf, VIEWS, viewed } from "../app/ui/js/onair_view.js";

// 1.6: what OBS's screen shows, scene by scene.
const look = { score: true, casters: true, session: true, xp: true, last: true, goal: false, pop: true, place: "tl" };
const show = (over = {}) => ({ kind: "set", onAir: true, scene: "live", look, casters: [{ name: "K" }], card: null, replay: false, ...over });
const on = (d: unknown, o = {}) => Object.entries(layers(d, o)).filter(([, v]) => v).map(([k]) => k).sort();

Deno.test("nothing at all off air, except in the studio's own preview", () => {
  assertEquals(on(show({ onAir: false })), []);
  assertEquals(on(show({ onAir: false }), { preview: true }), ["casters", "score"]);
});

Deno.test("in play: score and casters; between two maps: the full screen; the stat over any of them", () => {
  assertEquals(on(show()), ["casters", "score"]);
  assertEquals(on(show({ scene: "between", card: { value: "71 %" } })), ["card", "full"]);
  assertEquals(on(show({ look: { ...look, score: false }, casters: [] })), []);
  assertEquals(on(show(), { part: "score" }), ["score"]);
});

Deno.test("a slow motion keeps the score even between two maps", () => {
  assertEquals(on(show({ scene: "between", replay: true })), ["casters", "replay", "score"]);
});

Deno.test("alone: the bar, and the match that has just ended", () => {
  assertEquals(on(show({ kind: "solo", casters: [], solo: { pop: { key: "k" } } })), ["bar", "pop"]);
  assertEquals(on(show({ kind: "solo", casters: [], solo: { pop: null }, scene: "pause" })), ["full"]);
  assertEquals(on(show({ kind: "solo", solo: { pop: { key: "k" } }, card: { text: "x" } })), ["bar", "card"]);
});

Deno.test("the corners never meet, whatever the place of the score", () => {
  for (const p of ["tl", "tr", "bl", "br"]) assertEquals([new Set(Object.values(corners(p))).size, corners(p).pop, corners(p).build], [3, corners(p).card, corners(p).card]);
});

Deno.test("one team on each side of the clock: the casters and the sentences take the other edge", () => {
  assertEquals([corners("tl", "sides"), corners("br", "sides")], [{ score: "t", casters: "bl", card: "br", pop: "br", build: "br" }, { score: "b", casters: "tl", card: "tr", pop: "tr", build: "tr" }]);
  assertEquals(corners("tr", "mini"), corners("tr"));
});

Deno.test("the look tab: every screen from the same show, without going on air", () => {
  const now = Date.parse("2026-12-22T20:00:00Z"), d = show({ onAir: false, until: null, say: { value: "71 %", text: "x" } });
  const see = (v: string) => on(viewed(d, v, now), { preview: true });
  assertEquals(VIEWS.set.map(see), [["casters", "score"], ["card", "casters", "score"], ["casters", "score"], ["full"], ["full"], ["full"], ["full"], ["full"], ["full"]]);
  assertEquals([viewed(d, "intro", now).intro, viewed(d, "pause", now).until, viewed(d, "end", now).until, viewed(d, "nothing", now) === d], [true, "2026-12-22T20:05:00.000Z", null, true]);
  const solo = show({ kind: "solo", casters: [], solo: { pop: { key: "k" } } });
  assertEquals([on(viewed(solo, "live", now), { preview: true }), on(viewed(solo, "pop", now), { preview: true })], [["bar"], ["bar", "pop"]]);
});

Deno.test("a team without a logo has its letters, in a colour that can be read on its own", () => {
  assertEquals(["Équipe bleue", "BH", "BlackHole", "Les Poulpes Très Énervés", "★ Nova ★", ""].map(tagOf), ["ÉB", "BH", "BLA", "LPT", "NOVA", "?"]);
  const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const c of ["#4F7BFF", "#FFC23D", "#FF5A5F", "#22C55E", "#B06BFF", "#FF7A1A", "#19D3DA", "#FF5DB1", "#C6F135", "#F4F4F6", "#000000"]) {
    const [x, y] = [lum(c), lum(inkOn(c))].sort((a, b) => b - a), ratio = (x + 0.05) / (y + 0.05);
    assertEquals([c, ratio >= 3], [c, true]);
  }
});

Deno.test("a short sentence stays on its line, a long one takes even lines", () => {
  assertEquals([sayWidth("BH mène"), sayWidth("x".repeat(60)), sayWidth("x".repeat(110)), sayWidth("x".repeat(160))], [null, 33, 40, 40]);
});

Deno.test("the countdown and the headline", () => {
  const now = Date.parse("2026-12-22T20:00:00Z"), at = (s: number) => new Date(now + s * 1000).toISOString();
  assertEquals([countdown(at(245), now), countdown(at(3723), now), countdown(at(-1), now), countdown(null, now)], ["4:05", "1:02:03", null, null]);
  const t = (a: number, b: number, winner: string | null = null) => headline({ a: { name: "A", score: a }, b: { name: "B", score: b }, winner });
  assertEquals([t(0, 0).key, t(1, 1).key, t(1, 2).key, t(1, 2).vars.team, t(3, 1, "a").key], ["versus", "tied", "leads", "B", "wins"]);
});

Deno.test("the gear takes the place of the sentence, and only when it is known", () => {
  const b = { card: { id: "build", text: "x" } };
  assertEquals([on(show({ ...b, build: { weaponName: "x" } })), on(show({ ...b, build: null }))], [["build", "casters", "score"], ["card", "casters", "score"]]);
  assertEquals(on(show({ kind: "solo", ...b, build: {}, solo: { pop: { key: "k" } } })), ["bar", "build"]);
});

Deno.test("what the screens need of a colour is worked out before the CSS", () => {
  assertEquals([mix("#FFFFFF", "#000000", 0.5), glow("#4F7BFF", 0.3), paint({ color: "#FFC23D" })["--ink"], paint({ color: "#FFC23D" })["--c-dark"]], ["#808080", "rgba(79, 123, 255, 0.3)", "#0D0D0F", "#BD902D"]);
});

Deno.test("OBS before 31 has the browser of 2022: nothing newer in what it draws, or a full screen would be see-through", async () => {
  const read = (f: string) => Deno.readTextFile(new URL(`../app/ui/${f}`, import.meta.url));
  const css = `${await read("css/onair.css")}${await read("css/ach.css")}${await read("css/tokens.css")}`.replace(/\/\*[\s\S]*?\*\//g, "");
  // Chromium 103: color-mix (111), :has (105), @container (105), nesting (112), oklch (111), subgrid (117), @scope and light-dark (118, 123), dvh (108).
  assertEquals(css.match(/color-mix|:has\(|@container|@scope|@starting-style|oklch|oklab|subgrid|light-dark|\d[ds]v[hw]|(^|[{;\s])&/g), null);
  const js = `${await read("js/onair.js")}${await read("js/onair_view.js")}${await read("js/dom.js")}${await read("js/i18n.js")}`;
  assertEquals(js.match(/\.(toSorted|toReversed|toSpliced)\(|\.with\(|Object\.groupBy|Promise\.withResolvers|new Set\([^)]*\)\.(union|intersection|difference)/g), null);
});

Deno.test("1.7.1: in play, what goes in a top corner stays under the game's own display", () => {
  // On 1080 lines: the players and the clock end at 120, the special gauge at 216, the counts and penalties at 262.
  assertEquals(["card", "build", "pop", "bar"].map((k) => [Number(topOf("tl", k, true)) > 262, Number(topOf("tr", k, true)) > 262]), Array(4).fill([true, true]));
  // The score is narrow enough to stay beside the players; a full screen hides the game.
  assertEquals([topOf("tl", "score", true), topOf("tr", "card", false), topOf("br", "card", true)], [null, null, null]);
});

Deno.test("a drawing for the whole screen in play holds the score and the casters itself (1.9.7)", () => {
  assertEquals(on(show({ skin: { parts: { live: {} } } })), ["frame"]);
  assertEquals([on(show({ skin: { parts: { score: {}, solo: {} } } })), on(show({ skin: { parts: { live: {} } }, scene: "between" }))], [["casters", "score"], ["full"]]);
  assertEquals(on(show({ kind: "solo", casters: [], solo: { pop: { key: "k" } }, skin: { parts: { solo: {}, live: {} } } })), ["frame", "pop"]);
});
