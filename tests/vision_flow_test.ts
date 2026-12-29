import { assert_, assertEquals } from "./_assert.ts";
import { Flow } from "../app/ui/js/vision/flow.js";

/** A video being watched: `at(wall)` the second of the match on the picture, null when it is not there. Eight pictures a second. */
function run(at: (w: number) => number | null, end: number, o: { L?: number; same?: (w: number) => boolean; bad?: (w: number, sec: number) => number } = {}) {
  const f = new Flow(), L = o.L ?? 300, out: { w: number; m: number | null; t: number | null; jump: string | null; again: boolean; rate: number; sec: number | null }[] = [];
  let zero = 0;
  for (let i = 0; i < end * 8; i++) {
    const w = i / 8 + 0.013, m = at(w), real = m === null ? null : Math.max(0, Math.ceil(L - m) - (Number.isInteger(m) ? 0 : 0) - (m > 0 ? 1 : 0)), sec = real === null ? null : o.bad?.(w, real) ?? real, r = f.add(w, sec, () => o.same?.(w) ?? true);
    zero = f.zero ?? 0;
    // The time of the match this flow gives: from the start.
    out.push({ w, m, t: r ? r.t - zero + L : null, jump: r?.jump ?? null, again: r?.again ?? false, rate: f.rate, sec });
  }
  return { f, out, off: (from: number, to: number) => Math.max(0, ...out.filter((x) => x.w >= from && x.w < to && x.m !== null && x.t !== null).map((x) => Math.abs(x.t! - x.m!))), jumps: out.filter((x) => x.jump).map((x) => `${x.jump} ${Math.round(x.w)}`) };
}

Deno.test("a stream as it comes: the time of the match, to a fraction of a second, with the clock hidden for a while", () => {
  const r = run((w) => (w < 3 ? 0 : w > 40 && w < 52 ? null : w - 3), 120);
  assertEquals(r.jumps, ["new 0"]);
  assert_(r.off(5, 120) < 0.8, String(r.off(5, 120)));
  assertEquals(r.out.some((x) => x.again), false);
});

Deno.test("a video on pause, then twice as fast, then slowly", () => {
  const at = (w: number) => (w < 20 ? 10 + w : w < 50 ? 30 : w < 80 ? 30 + (w - 50) * 2 : 90 + (w - 80) * 0.5), r = run(at, 130);
  assertEquals(r.jumps, ["new 0"]);
  assert_(r.off(1, 130) < 1.3, String(r.off(1, 130)));
  assertEquals([r.out.find((x) => x.w > 45)!.rate, r.out.find((x) => x.w > 60)!.rate, r.out.at(-1)!.rate], [1, 2, 0.5]);
});

Deno.test("wound back, then ahead: the same match, and what was already seen is said to be", () => {
  const at = (w: number) => (w < 60 ? 20 + w : w < 75 ? 50 + (w - 60) : w < 130 ? 140 + (w - 75) : 195 + (w - 130)), r = run(at, 140);
  assertEquals(r.jumps, ["new 0", "back 60", "ahead 75"]);
  assert_(r.off(62, 140) < 1.2, String(r.off(62, 140)));
  assertEquals([r.out.filter((x) => x.w > 61 && x.w < 74).every((x) => x.again), r.out.filter((x) => x.w > 77).some((x) => x.again)], [true, false]);
});

Deno.test("another match: after a break, or straight away when its colours are not the same", () => {
  const r = run((w) => (w < 100 ? 100 + w : w < 130 ? null : w < 133 ? 0 : w - 133), 160);
  assertEquals(r.jumps, ["new 0", "new 130"]);
  assert_(r.off(135, 160) < 0.8);
  const cut = run((w) => (w < 50 ? 40 + w : 12 + (w - 50)), 80, { same: (w) => w < 50 });
  assertEquals(cut.jumps, ["new 0", "new 50"]);
  // Twice in a row in the same colours, without a break: the player's own word, or the deaths, tell.
  const f = run((w) => (w < 50 ? 40 + w : 12 + (w - 50)), 60).f, t = f.t;
  f.split();
  assert_(f.t > t + 900 && f.add(60.1, f.sec!)!.again === false);
});

Deno.test("a clock badly read now and then changes nothing", () => {
  const r = run((w) => 5 + w, 90, { bad: (w, s) => (Math.floor(w * 8) % 23 === 5 ? s + 6 : Math.floor(w * 8) % 31 === 9 ? Math.max(0, s - 40) : s) });
  assertEquals(r.jumps, ["new 0"]);
  assert_(r.off(1, 90) < 0.8, String(r.off(1, 90)));
});

Deno.test("overtime: the clock stays at 0:00 and time goes on", () => {
  const r = run((w) => 280 + w, 50);
  assertEquals(r.jumps, ["new 0"]);
  assert_(Math.abs(r.out.at(-1)!.t! - r.out.at(-1)!.m!) < 1);
});

Deno.test("a digit misread as long as it shows does not wind the match back (1.9.8)", () => {
  // 2:40 read as 2:46, then 2:30 as 2:36, one second each.
  const r = run((w) => 100 + w, 60, { bad: (_, sec) => (sec === 160 || sec === 150 ? sec + 6 : sec) });
  assertEquals(r.jumps, ["new 0"]);
  assert_(r.off(1, 60) < 0.8, String(r.off(1, 60)));
  assertEquals(r.out.some((x) => x.again), false);
});

Deno.test("five seconds back or ahead with an arrow key: followed within two seconds, on pause as well (1.9.8)", () => {
  const r = run((w) => (w < 30 ? 60 + w : w < 50 ? 55 + w : 60 + w), 70);
  assertEquals(r.jumps.map((x) => x.split(" ")[0]), ["new", "back", "ahead"]);
  assert_(r.off(32.2, 50) < 1.2 && r.off(52.2, 70) < 1.2, `${r.off(32.2, 50)} ${r.off(52.2, 70)}`);
  const still = run((w) => (w < 30 ? 60 + w : 84.5), 40);
  assertEquals(still.jumps.map((x) => x.split(" ")[0]), ["new", "back"]);
});
