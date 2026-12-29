import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { Letters } from "../app/film/letters.ts";
import { learnNames, whoIs } from "../app/film/names.ts";
import { letters, lineAt, pack, type Pic } from "../app/ui/js/vision/names.js";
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
