import { assertEquals } from "./_assert.ts";
import { Instant } from "../app/ui/js/vision/instant.js";
import { gunOf, likeEach } from "../app/ui/js/vision/icons.js";

// What has just happened, told on the picture where it shows (1.9.7).
type Now = { t: number; sec: number; zero: number; running: boolean; down: boolean[]; shine: number[]; counts: number[]; hold: (boolean | null)[] };
const ZERO = 300, none = () => Array(8).fill(false), still = () => Array(8).fill(0);
/** Pictures five times a second, from one second of the match to another. */
function play(on: Instant, m: unknown, from: number, to: number, at: (t: number) => Partial<Now>, fresh = true) {
  const out: string[] = [];
  for (let t = from; t < to; t = Math.round((t + 0.2) * 10) / 10) {
    const now: Now = { t, sec: Math.floor(ZERO - t), zero: ZERO, running: true, down: none(), shine: still(), counts: [100, 100], hold: [null, null], ...at(t) };
    for (const x of on.add(now, m, fresh)) out.push(`${x.id} ${x.k ?? "-"} ${x.side} ${(x.t + ZERO).toFixed(1)}${x.lost ? " lost" : ""}`);
  }
  return out;
}
const only = (k: number, on: boolean) => none().map((_, i) => i === k && on), shine = (k: number, on: boolean) => still().map((_, i) => (i === k && on ? 0.8 : 0));
const m = { top: 300 };

Deno.test("a fall, a special ready then thrown, a special lost: told within two pictures", () => {
  const on = new Instant();
  assertEquals(play(on, m, 20, 40, (t) => ({ down: only(2, t >= 24 && t < 32), shine: shine(5, t >= 25 && t < 30) })), ["down 2 0 24.2", "ready 5 1 26.0", "used 5 1 30.2"]);
  assertEquals(play(on, m, 40, 50, (t) => ({ down: only(5, t >= 46), shine: shine(5, t >= 42 && t < 46) })), ["ready 5 1 43.0", "down 5 1 46.2 lost"]);
  // One picture alone says nothing.
  assertEquals(play(new Instant(), m, 20, 24, (t) => ({ down: only(1, t === 21) })), []);
});

Deno.test("the objective, an overtaking, and the four down at once", () => {
  assertEquals(play(new Instant(), m, 20, 40, (t) => ({ hold: t >= 22 && t < 30 ? [true, false] : [false, false], counts: t < 24 ? [100, 100] : t < 34 ? [80, 90] : [80, 70] })), ["hold - 0 22.4", "free - 0 30.4", "lead - 1 34.4"]);
  const four = play(new Instant(), m, 20, 24, (t) => ({ down: none().map((_, i) => i > 3 && t >= 21 + (i - 4) * 0.2) }));
  assertEquals([four.length, four.at(-1)], [5, "wipe - 1 21.8"]);
});

Deno.test("joined on the way, or wound back: who was down already is not news, and nothing is told twice", () => {
  const on = new Instant(), at = (t: number) => ({ down: only(3, t >= 58 && t < 66), shine: shine(0, t >= 50 && t < 70) });
  assertEquals(play(on, m, 60, 72, at), ["used 0 0 70.2"], "down since before it was opened, and the special as well");
  assertEquals([on.down[3], on.ready[0]], [false, false]);
  // Back to what nobody has read: told as it comes, in the order of the match.
  assertEquals(play(on, m, 45, 60, at), ["ready 0 0 51.0", "down 3 0 58.2"]);
  assertEquals(play(on, m, 60, 72, at, false), [], "read before");
  assertEquals(on.list.map((x) => `${x.id} ${Math.round(x.t + ZERO)}`), ["ready 51", "down 58", "used 70"]);
  assertEquals(on.upTo(60 - ZERO, 5).map((x) => x.id), ["ready", "down"], "what comes later in the match is not told yet");
  assertEquals(play(on, { top: 300 }, 20, 21, () => ({})), []);
  assertEquals(on.list, [], "another match");
});

Deno.test("the weapon of an icon: close to another one, it is said only when it is plainly ahead", () => {
  const id = (n: number) => btoa(`Weapon-${n}`);
  assertEquals(gunOf({ [id(1020)]: 0.9, [id(40)]: 0.4 }), id(1020));
  assertEquals([gunOf({ [id(1030)]: 0.57, [id(1120)]: 0.56 }), gunOf({ [id(1030)]: 0.45 }), gunOf(null)], [null, null, null]);
  assertEquals(gunOf({ [id(1030)]: 0.57, [id(1031)]: 0.56, [id(40)]: 0.3 }), id(1030), "the same weapon with other bombs is no doubt");
  assertEquals(gunOf({ [id(1020)]: 0.63, [id(1000)]: 0.61 }), id(1020));
  assertEquals(likeEach(new Uint8ClampedArray(32 * 32 * 3), [200, 40, 40], new Map()), {});
});

Deno.test("while the map hides the strip its cards say who falls, and nothing is told twice once it is back (1.9.8)", () => {
  const on = new Instant(), one = { top: 300, zero: ZERO }, nobody = Array(8).fill(0);
  play(on, one, 20, 30, () => ({}));
  const cards = (t: number, down: number[], own = true) => on.told(nobody.map((_, k) => (k < 4 && !own ? null : down.includes(k) ? 1 : 0)), t, one);
  // Six down: seen once, then again.
  cards(30.4, [6]);
  assertEquals(on.down[6], false);
  cards(30.8, [6]), cards(31.2, [6]);
  assertEquals([on.down[6], on.upTo(0, 9).map((x) => [x.id, x.k, Math.round((x.t + ZERO) * 10) / 10])], [true, [["down", 6, 30.8]]]);
  // Whose map it is is not known: nothing is said of the four on that side.
  cards(31.6, [1, 6], false), cards(32, [1, 6], false);
  assertEquals(on.down[1], false);
  // The strip is back after ten seconds, with the same player down: no news.
  for (let t = 32.4; t < 40; t += 0.4) cards(t, t < 38 ? [6] : []);
  assertEquals([on.down[6], play(on, one, 40, 42, () => ({}))], [false, []]);
});
