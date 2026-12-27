import { assert_, assertEquals } from "./_assert.ts";
import { against, findings, flip, phases, pick, runs, short, wording } from "../app/ui/js/vision/coach.js";

type Film = Parameters<typeof findings>[0];
type S = [number, number][];
/** A quiet match of five minutes, seen by the player at the first place. */
const quiet = (over: Partial<Film> = {}): Film => ({
  v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: Array.from({ length: 8 }, () => [] as S), ready: Array.from({ length: 8 }, () => [] as S), counts: null, hold: [[], []], blind: [], ink: [null, null],
  check: { seen: 0, of: 0, off: 0, covered: 1 }, eyes: null, ...over,
});
const at = (...t: number[]): S => t.map((x) => [x, x + 8]), dead = at;
const ids = (f: Film, outcome = "loss") => findings(f, 0, outcome).map((x) => x.id);
const one = (f: Film, id: string, outcome = "loss") => findings(f, 0, outcome).find((x) => x.id === id);

Deno.test("the coach says nothing of a match where nothing is plain", () => {
  assertEquals(ids(quiet()), ["safe"]);
  assertEquals(ids(quiet({ len: 100 })), []);
});

Deno.test("the runs of a counter, and the times a side is not complete", () => {
  const f = quiet({ counts: [[[10, 99], [11, 98], [12, 97], [40, 96], [41, 90]], [[20, 95]]], down: [at(9), at(12), at(60), [], at(40), [], [], []] });
  assertEquals(runs(f, 0).map((r) => [r.from, r.to, r.points, r.us, r.them]), [[10, 12, 3, 3, 4], [40, 41, 7, 4, 4]]);
  assertEquals(short(f, 0), [{ from: 9, to: 20, n: 2 }, { from: 60, to: 68, n: 1 }]);
});

Deno.test("the coach: the team", () => {
  // Never complete for a long while, one after the other.
  assertEquals(one(quiet({ down: [at(100, 120), at(106), at(113), [], [], [], [], []] }), "loop")!.v, { sec: 28, n: 4 });
  // Fights won by two and nothing after; then the same with points.
  const won = [[], [], [], [], at(50, 100, 150), at(51, 101, 151), [], []] as S[], flat = [[[1, 99]], [[1, 99]]] as S[];
  assertEquals(one(quiet({ down: won, counts: flat }), "wasted")!.v, { n: 3, of: 3 });
  const paid = one(quiet({ down: won, counts: [[[1, 99], [55, 80], [105, 60], [155, 40]], [[1, 99]]] }), "conv")!;
  assertEquals([paid.v, paid.good, paid.parts.length], [{ n: 3, of: 3 }, true, 3]);
  // Their longest run, and who stood when it began.
  const run = one(quiet({ down: [at(95), at(97), [], [], [], [], [], []], counts: [[[1, 99]], [[1, 99], [100, 95], [103, 80], [106, 62]]] }), "run")!;
  assertEquals([run.v, run.parts], [{ n: 37, sec: 6, us: 2, them: 4 }, [{ from: 88, to: 110 }]]);
  // Two specials ready against none, and the fight is lost.
  const guns = quiet({ down: [at(50, 150), at(51, 151), [], [], [], [], [], []], ready: [[], [], [], [], [[40, 60], [140, 160]], [[45, 60], [145, 160]], [], []] });
  assertEquals(one(guns, "outgunned")!.v, { n: 2, of: 2 });
  // Specials used while two are missing.
  assertEquals(one(quiet({ down: [at(50, 150), at(50, 150), [], [], [], [], [], []], ready: [[], [], [[30, 54], [130, 154]], [], [], [], [], []] }), "down")!.v, { n: 2, of: 2 });
  // Nobody answers for yours; theirs are always answered.
  const alone = quiet({ down: [at(20, 80, 140), at(40, 100, 160), at(60, 120), [], at(200.5, 230.5), at(215.5, 245.5), [], at(260)] });
  assertEquals([one(alone, "untraded"), one({ ...alone, down: [at(20, 80, 140, 201), at(40, 100, 160, 216), at(60, 120, 231, 246), [], at(200.5, 230.5), at(215.5, 245.5), [], []] }, "untraded")?.v], [undefined, { n: 8, of: 12 }]);
  // Ahead with half a minute left, and lost.
  assertEquals(one(quiet({ down: [at(275), at(280), [], [], [], [], [], []], counts: [[[1, 99], [200, 40]], [[1, 99], [210, 50], [285, 20]]] }), "final")!.v, { n: 2 });
  assertEquals(one(quiet({ counts: [[[1, 99], [200, 60], [280, 10]], [[1, 99], [150, 30]]] }), "comeback", "win")!.v, { n: 69 });
});

Deno.test("the coach: one player", () => {
  assertEquals(one(quiet({ down: [[[50, 58], [66, 74], [80, 88]], [], [], [], [], [], [], []] }), "again")!.v, { n: 2, of: 3 });
  assertEquals(one(quiet({ down: [at(50, 100, 150), [], [], [], [], [], [], []] }), "picked")!.v, { n: 3, of: 3 });
  const eyes = { gauge: [[0, 0], [40, 80], [51, 40], [120, 90], [151, 45], [200, 70], [221, 20]] as S, kills: [[48, 4], [60, 5], [148, 6]] as [number, number | null][] };
  const f = quiet({ down: [at(50, 150, 220), [], [], [], at(48), at(60), at(148), []], eyes });
  assertEquals([one(f, "gauge")!.v, one(f, "paid")!.v], [{ n: 80 }, { n: 2, of: 3 }]);
  assertEquals(one(quiet({ eyes: { gauge: [], kills: [[50, 4], [52, 5], [55, 6]] }, down: [[], [], [], [], at(50), at(52), at(55), []] }), "streak")!.v, { n: 3 });
  // Seen from another player's side, only what the picture told of the first is left out.
  assert_(!findings({ ...f, eyes: null }, 1, "loss").some((x) => x.who === "you" && !x.good));
});

Deno.test("the coach judges each player by their part in the team", () => {
  const team = (roles: string[], over: Record<number, { kills?: number; deaths?: number; specials?: number }> = {}) => ({
    players: roles.map((role, ord) => ({ ord, role, kills: 8, deaths: 5, specials: 4, ...over[ord] })),
    norms: { aggro: { kills: 2, deaths: 1.5, specials: 0.6 }, mid: { kills: 1.6, deaths: 1.2, specials: 0.8 }, support: { kills: 1.2, deaths: 1.1, specials: 1.2 }, back: { kills: 1.4, deaths: 0.8, specials: 0.8 } },
  });
  const all = ["aggro", "mid", "support", "back", "aggro", "mid", "support", "back"], found = (f: Film, who: number, roles = all, over = {}) => findings(f, who, "loss", team(roles, over));
  // Falling first in the fights you lose: whoever opens may, the one who holds from afar should not.
  const first = quiet({ down: [at(50, 120), at(52, 122, 190), at(192), [], [], [], [], []] });
  assertEquals(found(first, 1).filter((x) => /opener|backFirst/.test(x.id)), []);
  const back = found(first, 1, ["back", "mid", "support", "aggro", ...all.slice(4)]).find((x) => x.id === "backFirst")!;
  assertEquals([back.v, back.role, back.who], [{ ord: 0, n: 2, of: 3 }, "back", "team"]);
  // The same seven deaths: too many for one role, about right for the other.
  const seven = quiet({ down: [at(20, 50, 80, 110, 140, 170, 200), [], [], [], [], [], [], []] }), n = { 0: { deaths: 7 } };
  assertEquals([found(seven, 0, all, n).find((x) => x.id === "normDeaths"), found(seven, 0, ["back", ...all.slice(1)], n).find((x) => x.id === "normDeaths")!.v], [undefined, { n: 7, m: 4 }]);
  // Few specials weigh more for whoever is there to have some.
  const few = (role: string) => found(quiet(), 0, [role, ...all.slice(1)], { 0: { deaths: 0, specials: 1 } }).find((x) => x.id === "normSp")!;
  assertEquals([few("support").v, few("support").weight > few("mid").weight], [{ n: 1, m: 6 }, true]);
  // Entries nobody pays for: said of the one who opens only.
  const alone = quiet({ down: [at(50, 100, 150), at(53, 103, 153), [], [], [], [], [], []] });
  assertEquals([found(alone, 0).find((x) => x.id === "entry")!.v, found(alone, 0, ["mid", ...all.slice(1)]).find((x) => x.id === "entry")], [{ n: 3, of: 3 }, undefined]);
  // Staying alive is not a fault for the one behind.
  const hidden = quiet({ down: [at(30, 90), at(10, 40, 70, 100, 130, 160, 190, 220), at(20, 50, 80, 110, 140, 170, 200, 230), at(25, 55, 85, 115, 145, 175, 205, 235), [], [], [], []] });
  assertEquals([found(hidden, 0).some((x) => x.id === "front"), found(hidden, 0, ["back", ...all.slice(1)]).some((x) => x.id === "front")], [true, false]);
});

Deno.test("the coach: the other side, seen the way yours is", () => {
  const f = quiet({ down: [dead(20), [], [], [], at(50, 90, 130), at(43, 83, 123), [], dead(60, 150, 210)], ready: [[], [], [], [], [[30, 40]], [], [], []], counts: [Array.from({ length: 80 }, (_, i) => [45 + i * 1.2, 99 - i] as [number, number]), [[1, 99]]] });
  assertEquals([flip(flip(f)), flip(f).who], [{ ...f, eyes: null }, [4, 5, 6, 7, 0, 1, 2, 3]]);
  // They come one short, and one of them gets caught alone.
  const a = against(f, "win", {});
  assertEquals([[...a.work, ...a.rest].find((x) => x.id === "trickle")!.v, a.who!.ord, a.who!.id], [{ n: 3, of: 6 }, 4, "picked"]);
  assert_([...a.work, ...a.rest].every((x) => !x.good && x.who === "team"));
});

Deno.test("the coach: the fights by who holds the objective", () => {
  // Yours runs from 45 to 60, theirs from 100 to 115.
  const count = (from: number): S => [[0, 100], ...Array.from({ length: 15 }, (_, i) => [from + i, 99 - i] as [number, number])];
  const f = quiet({ counts: [count(45), count(100)], down: [at(20, 108), at(21), [], [], at(50, 105), at(51), [], []] });
  assertEquals(phases(f), { retake: [0, 0, 1], even: [0, 1, 0], hold: [1, 0, 0], takes: [[1, 15, 15], [1, 15, 15]] });
  assertEquals(phases(quiet()), null);
});

Deno.test("the coach never says the same thing twice", () => {
  const f = (id: string, theme: string, weight: number, good = false) => ({ id, theme, weight, good, who: "team" as const, v: {}, parts: [] });
  const p = pick([f("a", "x", 0.9), f("b", "x", 0.8), f("c", "y", 0.7), f("d", "z", 0.6), f("e", "w", 0.5), f("g", "x", 0.4, true), f("h", "x", 0.3, true)]);
  assertEquals([p.work.map((x) => x.id), p.well.map((x) => x.id), p.rest.map((x) => x.id)], [["a", "c", "d"], ["g"], ["b", "e", "h"]]);
  // One match always gets the same words, and the next ones get others.
  const said = Array.from({ length: 40 }, (_, i) => wording(`match${i}`, "run", 3));
  assertEquals([wording("match7", "run", 3) === said[7], new Set(said).size], [true, 3]);
});

Deno.test("the coach: the numbers and the specials", () => {
  // Trades made while already one short.
  const swaps = quiet({ down: [at(50, 100, 150, 200), at(52.5, 102.5, 152.5, 202.5), [], [], at(53, 103, 153, 203), [], [], []] });
  assertEquals(one(swaps, "trade")!.v, { n: 4 });
  assertEquals(one(quiet({ down: [at(20, 40, 60, 80, 100), at(120, 140), [], [], [], [], [], []] }), "less")!.v, { less: 56, more: 0 });
  // Two of yours at the same instant, three times; a third right after them is still the same moment.
  assertEquals(one(quiet({ down: [at(50, 100, 150), at(51, 101, 151), at(51.8), [], [], [], [], []] }), "bunch")!.v, { n: 3 });
  // Their specials are about for a small part of the match, and most of your deaths come in it.
  const flying = quiet({ down: [at(50, 150), at(101, 201), at(251), [], at(60), [], [], []], ready: [[], [], [], [], [[40, 48], [90, 98], [140, 148], [190, 198], [240, 248]], [], [], []] });
  assertEquals(one(flying, "hit")!.v, { n: 5, of: 5 });
  // The same deaths when a special is up all the time say nothing.
  const always = Array.from({ length: 40 }, (_, i) => [i * 7, i * 7 + 1] as [number, number]);
  assertEquals(one({ ...flying, ready: [[], [], [], [], always, [], [], []] }, "hit"), undefined);
  const many = Array.from({ length: 12 }, (_, i) => [10 + i * 20, 15 + i * 20] as [number, number]);
  assertEquals(one(quiet({ ready: [many.slice(0, 4), [], [], [], many, [], [], []] }), "fewerSp")!.v, { us: 4, them: 12 });
});

Deno.test("the coach: who holds the objective", () => {
  const c = (l: S) => l, down = [at(60, 110, 160, 210), at(61, 111, 161, 211), [], [], [], [], [], []];
  // Four fights while nobody scores, all lost.
  assertEquals(one(quiet({ down, counts: [c([[1, 99], [2, 98]]), c([[290, 90]])] }), "even")!.v, { n: 4, of: 4 });
  // They hold. Two of yours fall in one go: a retake by four. One goes ahead alone and the next comes seven seconds later: by three.
  const thin = quiet({ down: [at(50, 90, 130), at(55, 95, 135), [], [], [], [], [], []], counts: [c([[1, 99]]), c(Array.from({ length: 80 }, (_, i) => [45 + i * 1.2, 99 - i] as [number, number]))] });
  assertEquals([one(thin, "trickle"), one({ ...thin, down: [at(50, 90, 130), at(43, 83, 123), [], [], [], [], [], []] }, "trickle")!.v], [undefined, { n: 3, of: 5 }]);
  const led = quiet({ counts: [c([[0, 100], [10, 99], [20, 60]]), c([[0, 100], [250, 80], [280, 40]])] });
  assertEquals([one(led, "led")!.v, one(led, "led", "win"), one(led, "drought")!.v.sec], [{ p: 90 }, undefined, 280]);
});

Deno.test("the coach: what your eyes add", () => {
  const eyes = { gauge: [] as S, kills: [[52, 4], [92, 5], [131, 6], [172, 7], [211, 4]] as [number, number | null][] };
  const f = quiet({ down: [[], at(50, 90, 130), at(170, 210), at(20, 240, 260), at(52, 211), at(92), at(131), at(172)], ready: [[[40, 49], [120, 128], [160, 168]], [], [], [], [[45, 52]], [[80, 92]], [], []], eyes });
  assertEquals([one(f, "cover")!.v, one(f, "deny")!.v, one(f, "after")!.v], [{ n: 5, of: 8 }, { n: 2 }, { n: 3, of: 3 }]);
  // A teammate's recording that shows only a part of the match: the deaths it did not see do not count.
  assertEquals(one({ ...f, eyes: { ...eyes, cover: [[0, 100]] } as Film["eyes"] }, "cover"), undefined);
  assertEquals(one(quiet({ down: [at(21, 100), at(40), [], [], at(90), [], [], []] }), "early")!.v, { sec: 21 });
});
