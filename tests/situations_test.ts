import { assert_, assertEquals } from "./_assert.ts";
import { situations, SITUATIONS } from "../app/ui/js/vision/situations.js";
import { settle } from "../app/ui/js/vision/settle.js";
import { runs } from "../app/ui/js/vision/coach.js";
import type { Film, Span } from "../app/ui/js/vision/facts.js";

const none = (): Span[][] => Array.from({ length: 8 }, () => []);
const film = (o: Partial<Film> & { down?: Span[][]; ready?: Span[][] }): Film => ({ v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: none(), ready: none(), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 }, ...o });
const ids = (f: Film, o = {}) => situations(f, o).map((s) => `${s.id}${s.side ?? ""}`);
const down = (...l: [number, number, number][]) => {
  const d = none();
  for (const [k, a, b] of l) d[k].push([a, b]);
  return d;
};

Deno.test("a side swept away, the advantage that brings points, and the lead that changes", () => {
  const f = film({
    down: down([4, 60, 69], [5, 61, 70], [6, 62, 71], [7, 63, 72]),
    counts: [[[0, 100], ...Array.from({ length: 30 }, (_, i) => [66 + i, 99 - i] as [number, number])], [[0, 100], ...Array.from({ length: 20 }, (_, i) => [20 + i, 99 - i] as [number, number])]],
  }), all = situations(f), of = (id: string) => all.find((s) => s.id === id)!;
  assert_(of("wipe").side === 1 && !of("wipe").good && of("wipe").t === 63);
  assert_(!all.some((s) => s.id === "burst" || s.id === "won"), "the wipe says it all");
  assertEquals([of("conv").side, of("conv").v.n], [0, 13]);
  assertEquals([of("lead").side, of("lead").v, of("lead").t], [0, { a: 79, b: 80 }, 86]);
  assertEquals([of("long").side, of("long").v.n], [0, 30]);
});

Deno.test("a fight turned while fewer, an advantage that brings nothing, and coming back one by one", () => {
  const f = film({
    down: down([0, 50, 58], [4, 54, 62], [5, 55, 63], [6, 56, 64], /* then theirs fall again on the way back */ [4, 63.5, 71], [5, 70, 78], [7, 74, 82]),
    counts: [[[0, 100], [200, 99]], [[0, 100], [210, 99]]],
  }), all = situations(f), of = (id: string) => all.find((s) => s.id === id);
  assertEquals([of("turned")?.side, of("turned")?.v], [0, { us: 3, them: 4 }]);
  assertEquals([of("wasted")?.side, of("wasted")?.good], [0, false]);
  assert_(of("trickle")?.side === 1 && of("trickle")!.v.n >= 2, JSON.stringify(of("trickle")));
  assert_(of("quiet")?.v.sec === 200);
});

Deno.test("specials: enough for a push, several at once, lost together; the opening that nobody takes", () => {
  const ready = none();
  ready[0] = [[30, 52]], ready[1] = [[35, 53]], ready[2] = [[36, 80]];
  ready[4] = [[100, 110]], ready[5] = [[90, 112]];
  const f = film({ ready, down: down([4, 55, 63], [5, 56, 64], [4, 110, 118], [5, 112, 120], [6, 140, 149], [7, 141, 150]), counts: [[[0, 100], [250, 99]], [[0, 100], [260, 99]]] });
  ready[0].push([130, 170]), ready[3] = [[131, 171]];
  const got = ids(f);
  for (const id of ["armed0", "comboWon0", "lost21", "missed0"]) assert_(got.includes(id), `${id} in ${got}`);
});

Deno.test("alone against three, and who it is; the carrier who gets far and falls", () => {
  const f = film({ down: down([0, 80, 95], [1, 81, 96], [2, 82, 97], [5, 210, 218]), carry: [[200, 210, 5]], line: [[0, 0], [200, 5], [205, -20], [209, -62]] });
  const all = situations(f, { rule: "rainmaker" }), last = all.find((s) => s.id === "last")!, push = all.find((s) => s.id === "push")!;
  assertEquals([last.side, last.k, last.v], [0, 3, { n: 4, sec: 13 }]);
  assertEquals([push.side, push.k, push.v.n], [1, 5, 67]);
  assert_(all.some((s) => s.id === "dropped" && s.k === 5));
});

Deno.test("while the match is on, only what is certain is said, and it does not change afterwards", () => {
  const whole = film({ down: down([4, 60, 69], [5, 61, 70], [6, 66, 75], [0, 120, 128], [1, 121, 129], [2, 122, 130]), counts: [[[0, 100], [68, 99], [69, 98], [70, 97], [71, 96], [72, 95], [73, 94]], [[0, 100], [140, 99]]] });
  const upTo = (t: number): Film => ({ ...whole, len: t, down: whole.down.map((l) => l.filter(([a]) => a < t).map(([a, b]) => [a, Math.min(b, t)] as Span)), counts: whole.counts!.map((c) => c!.filter(([a]) => a < t)) });
  // Ten seconds after the fight it is not known yet whether it paid off.
  assert_(!situations(upTo(75), { live: true }).some((s) => s.id === "conv" || s.id === "wasted"));
  const said = new Map<string, number>(), end = situations(whole).filter((s) => ["start", "won", "conv", "wasted", "burst", "wipe", "turned"].includes(s.id)).map((s) => `${s.id}${s.side}@${s.t}`);
  for (let t = 40; t <= 300; t += 1) for (const s of situations(upTo(t), { live: true })) if (["start", "won", "conv", "wasted", "burst", "wipe", "turned"].includes(s.id)) said.set(`${s.id}${s.side}@${s.t}`, said.get(`${s.id}${s.side}@${s.t}`) ?? t);
  assertEquals([...said.keys()].sort(), end.sort());
});

Deno.test("each situation has its words in French and in English", async () => {
  const seen = new Set(SITUATIONS);
  for (const l of ["fr", "en"]) {
    const t = JSON.parse(await Deno.readTextFile(new URL(`../app/ui/i18n/${l}.json`, import.meta.url))).sit ?? {};
    for (const id of seen) assert_(typeof t[id] === "string", `${l} ${id}`);
  }
});

Deno.test("a match joined on the way: what was there on arriving is no news, and nothing is said of what was not seen", () => {
  // Seen from 127 s on: two of theirs already down, 44 and 59 on the counters. Then a fight, and points.
  const f = film({ blind: [[0, 127]], down: down([6, 127, 131], [7, 127, 133], [5, 127.4, 135], [4, 160, 168], [5, 161, 169]), counts: [[[127, 44], [164, 43], [165, 42], [166, 41], [167, 40], [168, 39]], [[127.4, 59]]] }), got = ids(f);
  for (const no of ["long0", "long1", "run1", "burst1", "wipe1", "grip0", "start0", "stopped1"]) assert_(!got.includes(no), `${no} in ${got}`);
  assertEquals(situations(f).filter((s) => s.t < 150).map((s) => s.id), []);
  for (const yes of ["won0", "conv0"]) assert_(got.includes(yes), `${yes} in ${got}`);
  // A hole in the middle: nobody knows that the counters stood still during it.
  assertEquals(situations(film({ blind: [[60, 110]], counts: [[[0, 100], [55, 90]], [[0, 100], [112, 80]]] })).filter((s) => s.id === "quiet").map((s) => s.t), [0, 112]);
});

Deno.test("before the first picture and after the last one, the film says that nobody saw anything", () => {
  const players = Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null }));
  const raw = (from: number, to: number) => ({ from, to, down: none(), ready: none(), counts: [[[from, 44], [from + 20, 40]], [[from, 59]]], hold: [[], []], blind: [], ink: [null, null] });
  const late = settle(raw(-173, -20), { rule: "zones", duration: 300, players })!;
  assertEquals(late.blind, [[0, 127], [280, 300]]);
  assertEquals(late.check.covered, 0.51);
  assertEquals(runs(late, 0).map((r) => [r.from, r.points]), [[147, 4]]);
  // A second or two at the start is nothing.
  assertEquals(settle(raw(-298, 0), { rule: "zones", duration: 300, players })!.blind, []);
});

Deno.test("the part of each weapon counts: who opened and was answered, the back line down first or away", () => {
  const roles = ["aggro", "mid", "support", "back", "aggro", "mid", "support", "back"];
  // Our opener falls, theirs pay for it at once.
  const entry = situations(film({ down: down([0, 60, 68], [4, 62, 70], [5, 64, 72]) }), { roles }).find((s) => s.id === "entry")!;
  assertEquals([entry.side, entry.good, entry.k, entry.v], [0, true, 0, { n: 2, m: 1 }]);
  // Their back line falls first and the fight is lost for them.
  const back = situations(film({ down: down([7, 60, 68], [5, 62, 70], [4, 63, 71]) }), { roles }).find((s) => s.id === "backDown")!;
  assertEquals([back.side, back.good, back.k], [1, false, 7]);
  // Our back line was still away when the fight was taken.
  const away = situations(film({ down: down([3, 50, 66], [1, 60, 68], [2, 62, 70], [0, 63, 71]) }), { roles }).find((s) => s.id === "noBack");
  assertEquals([away?.side, away?.k], [0, 3]);
  // Without the parts, none of that is said.
  assert_(!ids(film({ down: down([0, 60, 68], [4, 62, 70], [5, 64, 72]) })).includes("entry0"));
});

Deno.test("specials are told with whose they are: together, kept, spent against us, for the way back", () => {
  const at = (id: string, f: Film, o = {}) => situations(f, o).find((s) => s.id === id);
  const ready = none();
  ready[0] = [[30, 58]], ready[2] = [[36, 59]];
  const combo = at("comboWon", film({ ready, down: down([4, 60, 68], [5, 61, 69]) }))!;
  assertEquals(combo.ks, [0, 2]);
  // Three ready and nobody uses them for half a minute.
  const kept = none();
  kept[0] = [[40, 80]], kept[1] = [[45, 82]], kept[3] = [[50, 84]];
  const hoard = at("hoard", film({ ready: kept }))!;
  assertEquals([hoard.side, hoard.good, hoard.v, hoard.ks], [0, false, { n: 3, sec: 30 }, [0, 1, 3]]);
  // They spend two, we spend none and win.
  const theirs = none();
  theirs[4] = [[30, 58]], theirs[6] = [[30, 59]];
  const against = at("against", film({ ready: theirs, down: down([4, 60, 68], [5, 61, 69], [0, 61.5, 70]) }))!;
  assertEquals([against.side, against.good, against.ks], [0, true, [4, 6]]);
  // Down one after the other while theirs was ready: the ones that were lost.
  const lost = none();
  lost[1] = [[50, 60]], lost[2] = [[50, 62]];
  assertEquals(at("lost2", film({ ready: lost, down: down([1, 60, 68], [2, 62, 70]) }))!.ks, [1, 2]);
});

Deno.test("locked in, alone and nothing lost, the KO that did not come, the zone kept", () => {
  // Each time one of theirs is back, down again within a few seconds.
  const locked = situations(film({ down: down([4, 50, 58], [4, 63, 71], [5, 52, 60], [5, 66, 74], [6, 54, 62], [6, 70, 78]) })).find((s) => s.id === "locked")!;
  assertEquals([locked.side, locked.good, locked.v], [1, false, { n: 3, sec: 9 }]);
  // Alone for thirteen seconds: the other side's counter did not move.
  const alone = (theirs: [number, number][]) => ids(film({ down: down([0, 80, 95], [1, 81, 96], [2, 82, 97]), counts: [[[0, 100], [40, 60]], theirs] }));
  assert_(alone([[0, 100], [30, 70]]).includes("held10") && !alone([[0, 100], [30, 70]]).includes("last0"));
  assert_(alone([[0, 100], [30, 70], [85, 69], [86, 68], [87, 67], [88, 66]]).includes("last0"));
  // Down to 5, and stopped there.
  const f = film({ counts: [[[0, 100], ...Array.from({ length: 95 }, (_, i) => [60 + i, 99 - i] as [number, number])], [[0, 100], [240, 90]]] });
  const saved = situations(f).find((s) => s.id === "koSaved")!;
  assertEquals([saved.side, saved.good, saved.v.n], [1, true, 5]);
  const held = situations(film({ hold: [[[30, 90]], []] }), { rule: "zones" }).find((s) => s.id === "held")!;
  assertEquals([held.side, held.v.sec], [0, 60]);
});
