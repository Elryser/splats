import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { Letters } from "../app/film/letters.ts";
import { learnNames, whoIs } from "../app/film/names.ts";
import { letters, lineAt, pack, type Pic, SAME_NAME, sameName } from "../app/ui/js/vision/names.js";
import { glyph, HEAVY, page, write } from "./name_draw.ts";

/** A name in the two ways a game could write it: thin during the match, heavy on the banners. */
const thin = (name: string): Pic => {
  const px = page(400, 60);
  write(px, 400, name, 10, 14, 15.8, { wide: 1.15, heavy: 0.6 });
  const line = lineAt(px, 400, 4, 14 - 3.6, 1, 190), at = letters(line)!;
  return pack(line, at[0], at[1]);
}, heavy = (name: string): Pic => {
  const px = page(400, 60);
  write(px, 400, name, 10, 14, 24, HEAVY);
  const step = 24 / 17.5, line = lineAt(px, 400, 4, 14 - 3.6 * step, step, 190), at = letters(line)!;
  return pack(line, at[0], at[1]);
};
/** Invented letters that hold in one piece, and those made of two parts side by side. */
const columns = (c: string) => [0, 1, 2].filter((x) => glyph(c).some((v, i) => v && i % 3 === x)).length, ABC = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"], whole = ABC.filter((c) => columns(c) === 3), parted = ABC.filter((c) => columns(c) === 2);
/** Names of the player's own matches, made of these letters. */
const NAMES = Array.from({ length: 40 }, (_, i) => Array.from({ length: 4 + (i % 4) }, (_, k) => whole[(i * 7 + k * 5) % whole.length]).join(""));
const NEW = [0, 3, 8, 11, 14].map((i) => Array.from({ length: 5 }, (_, k) => whole[(i * 3 + k * 11) % whole.length]).join("")).filter((n) => !NAMES.includes(n));

Deno.test("a name nobody has met is read letter by letter, once the names that are known have shown the letters", () => {
  assert_(whole.length > 14 && parted.length > 1 && NEW.length > 3, `${whole.length} ${parted.length}`);
  const known = NAMES.flatMap((name) => [{ name, pic: thin(name) }, { name, pic: heavy(name) }]), l = new Letters(known), seen = new Set(NAMES.join(""));
  for (const name of NEW.filter((n) => [...n].every((c) => seen.has(c)))) for (const pic of [thin(name), heavy(name)]) assertEquals(l.read(pic).text, name);
  assertEquals(l.read(heavy(`${NAMES[0]} ${NAMES[5].slice(0, 3)}`)).text, `${NAMES[0]} ${NAMES[5].slice(0, 3)}`, "a space is a space");
  // A letter nobody has shown yet: the name is not read, and what it looks like is said.
  const some = new Letters(known.filter((x) => !x.name.includes(NAMES[2][1]))), r = some.read(heavy(NAMES[2]));
  assertEquals([r.text, r.like !== null && r.like.test(NAMES[2]) && !r.like.test(NAMES[3])], [null, true]);
  assertEquals(new Letters([]).read(heavy("Kiri")), { text: null, like: null, sure: 0 });
});
Deno.test("a letter made of two parts is learned from the letters around it, and read as one", () => {
  const two = parted[0], known = [...NAMES, `${NAMES[1].slice(0, 2)}${two}${NAMES[1].slice(2, 4)}`].map((name) => ({ name, pic: heavy(name) }));
  assertEquals(new Letters(known.slice(0, -1)).read(heavy(`${NAMES[4].slice(0, 3)}${two}`)).text, null);
  assertEquals(new Letters(known).read(heavy(`${NAMES[4].slice(0, 3)}${two}`)).text, `${NAMES[4].slice(0, 3)}${two}`);
});
Deno.test("a match whose names were not those on the picture teaches nothing wrong: the letter seen most often stays", () => {
  const known = NAMES.map((name) => ({ name, pic: heavy(name) })), wrong = { name: NAMES[4], pic: heavy(NAMES[12]) };
  assertEquals(NAMES[4].length, NAMES[12].length);
  const l = new Letters([wrong, ...known, ...known, ...known]);
  for (const n of [NAMES[4], NAMES[12]]) assertEquals(l.read(heavy(n)).text, n);
});
Deno.test("who is on the banners: a name met once in the history, one spelled by its letters, one that a single player met can have", async () => {
  const { repo } = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const pair = (name: string) => [{ name, pic: heavy(name) }];
  assertEquals(whoIs(repo, [heavy(NAMES[0])]), [""], "nothing is known yet");
  // Two matches of the history: sixteen names, each of them met once.
  NAMES.forEach((n, i) => learnNames(repo, `m${i >> 3}`, pair(n)));
  assertEquals(whoIs(repo, [heavy(NAMES[0]), null, heavy(NEW[1])]), [NAMES[0], "", NEW[1]]);
  // The other way the game writes it says as much.
  learnNames(repo, "m1", [{ name: NAMES[3], pic: thin(NAMES[3]) }]);
  assertEquals(whoIs(repo, [page(1, 1) && null], [thin(NAMES[3])]), [NAMES[3]]);
});
Deno.test("a name that was read once stays read: the same banner, a moment later or in a smaller window, may be less clear (1.9.8)", async () => {
  const { repo } = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  NAMES.forEach((n, i) => learnNames(repo, `m${i >> 3}`, [{ name: n, pic: heavy(n) }]));
  // The foot of one letter is lost in what is behind it.
  const worn = (name: string, x: number): Pic => {
    const px = page(400, 60);
    write(px, 400, name, 10, 14, 24, HEAVY);
    for (let y = 30; y < 40; y++) for (let k = x; k < x + 9; k++) px.fill(22, (y * 400 + k) * 4, (y * 400 + k) * 4 + 3);
    const step = 24 / 17.5, line = lineAt(px, 400, 4, 14 - 3.6 * step, step, 190), at = letters(line)!;
    return pack(line, at[0], at[1]);
  };
  const bad = worn(NEW[1], 30);
  assertEquals(whoIs(repo, [bad]), [""], "not all of it is there");
  assertEquals(whoIs(repo, [heavy(NEW[1])]), [NEW[1]]);
  assertEquals(whoIs(repo, [bad, worn(NEW[2], 30)]), [NEW[1], ""], "and nobody else takes it");
});
/** The same name on the banner of a video watched in a small window: fewer points, and the grain of the video. */
const small = (name: string, seed: number, grain = 300): Pic => {
  const px = page(400, 60), S = 0.7, W = 280, H = 42, out = page(W, H);
  write(px, 400, name, 10, 14, 24, HEAVY);
  let r = seed * 7919;
  for (let y = 0; y < 60; y += 3) for (let x = 0; x < 400; x += 3) {
    const d = Math.abs((r = r * 48271 % 2147483647) / 2147483647 - 0.5) * grain;
    for (let j = 0; j < 3; j++) for (let k = ((y + j) * 400 + x) * 4; k < ((y + j) * 400 + Math.min(400, x + 3)) * 4; k++) if (k % 4 < 3) px[k] += px[k] > 120 ? -d : d * 0.35;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let sum = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) sum += px[(Math.min(59, Math.floor((y + (j + 0.5) / 4) / S)) * 400 + Math.min(399, Math.floor((x + (i + 0.5) / 4) / S))) * 4];
    out.fill(sum / 16, (y * W + x) * 4, (y * W + x) * 4 + 3);
  }
  const step = 24 / 17.5, line = lineAt(out, W, 4 * S, (14 - 3.6 * step) * S, step * S, 190), at = letters(line)!;
  return pack(line, at[0], at[1]);
};
Deno.test("a player met is known in a small window as well, by each letter of the name; a name that has another letter is not theirs (1.9.8)", async () => {
  const { repo } = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  NAMES.forEach((n, i) => learnNames(repo, `m${i >> 3}`, [{ name: n, pic: heavy(n) }]));
  const seen = NAMES.map((n, i) => small(n, i + 1)), like = NAMES.map((n, i) => sameName(heavy(n), seen[i]));
  assert_(like.filter((v) => v < SAME_NAME && v > 0.76).length > 35, "less alike than it takes for a whole name");
  const said = whoIs(repo, seen), right = said.filter((n, i) => n === NAMES[i]).length;
  assertEquals(said.filter((n, i) => n && n !== NAMES[i]), []);
  assert_(right >= NAMES.length * 0.8, `${right} of ${NAMES.length}`);
  // Known on one picture, they are on the next one, which is worse.
  const later = NAMES.map((n, i) => small(n, i + 1, 340));
  assert_(later.filter((p, i) => said[i] && sameName(heavy(NAMES[i]), p) < 0.76).length > 20, "too far from what is known of them");
  assertEquals(whoIs(repo, later).filter((n, i) => said[i] && n !== said[i]), []);
  // Nobody that was met: one letter is not the same.
  const other = NAMES.flatMap((n, i) => {
    const k = 1 + (i % (n.length - 2)), c = whole[(whole.indexOf(n[k]) + 3) % whole.length], name = n.slice(0, k) + c + n.slice(k + 1);
    return NAMES.includes(name) ? [] : [{ name, pic: small(name, i + 101) }];
  });
  assertEquals(whoIs(repo, other.map((o) => o.pic)).filter((n, i) => n && n !== other[i].name), []);
});
