import { assert_, assertEquals } from "./_assert.ts";
import { Cards, CARDS, cardsIn, eightNames, letters, lineAt, mapOpen, namesInBars, namesOf, type Pic, recall, remember, ROWS, SAME_NAME, sameName, unpack } from "../app/ui/js/vision/names.js";

/** Letters invented for the tests: strokes on a grid of 3 x 5, always the same ones for a letter, some of them going under the line. */
const glyph = (c: string) => {
  let n = c.charCodeAt(0) * 2654435761 % 4294967296;
  const cells = Array.from({ length: 15 }, () => (n = (n * 48271 + 11) % 2147483647, (n >> 12) % 100 < 50));
  for (let y = 0; y < 5; y++) {
    cells[y * 3] ||= y === n % 5;
    cells[y * 3 + 2] ||= y === (n >> 4) % 5;
  }
  return cells;
};
/** Draws a line of these letters, white, `h` high, and says how wide it is. */
function write(px: Uint8ClampedArray, W: number, text: string, x: number, y: number, h: number) {
  const cell = h / 5, wide = (c: string) => (c === " " ? h * 0.42 : cell * 2.6);
  let u = x;
  for (const c of text) {
    const g = c === " " ? null : glyph(c), w = wide(c);
    if (g) for (let j = Math.floor(y); j < y + h + 1; j++) for (let i = Math.floor(u); i < u + w + 1; i++) {
      // Four tries per point, so that edges are grey as in a real picture.
      let v = 0;
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const cx = Math.floor((i + a - u) / (w / 3)), cy = Math.floor((j + b - y) / cell);
        if (cx >= 0 && cx < 3 && cy >= 0 && cy < 5 && g[cy * 3 + cx]) v++;
      }
      const p = (j * W + i) * 4;
      for (let k = 0; k < 3 && v; k++) px[p + k] = Math.max(px[p + k], 22 + (v / 4) * 228);
    }
    // As far apart as the letters of the game are, in a picture 720 points high.
    u += w + (g ? 2.4 : 0);
  }
  return u - x;
}
const page = (w: number, h: number, v = 22) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : v;
  return px;
};
const wide = (text: string, h: number) => write(page(600, 60), 600, text, 4, 10, h);
/** A bar: its words in the middle of it. */
const bar = (text: string, dy = 0) => {
  const px = page(300, 40);
  write(px, 300, text, 150 - wide(text, 15.8) / 2, 6 + dy, 15.8);
  return lineAt(px, 300, 10, 6 - 3.6, 1, 280);
};
const show = (p: Pic) => unpack(p).reduce((n, v) => n + v, 0);

Deno.test("names in the bars: what changes between words that never do, whatever their place in the bar", () => {
  const who = ["Kiri", "Sena", "Ora", "Milo", "Kiri"], { pics, words } = namesInBars(who.map((w, i) => bar(`Zqtt ${w}!`, i % 3 - 1)));
  assert_(pics.every(Boolean) && words !== null);
  // As wide as the name alone, and the same one is recognised.
  pics.forEach((p, i) => assert_(Math.abs(p!.w - wide(who[i], 15.8)) < 6, `${who[i]}: ${p!.w} for ${wide(who[i], 15.8)}`));
  assert_(sameName(pics[0]!, pics[4]!) > SAME_NAME, String(sameName(pics[0]!, pics[4]!)));
  for (const i of [1, 2, 3]) assert_(sameName(pics[0]!, pics[i]!) < 0.75, `${who[i]} ${sameName(pics[0]!, pics[i]!)}`);
  // One name alone does not say where it starts, unless an earlier match did.
  assertEquals(namesInBars([bar("Zqtt Kiri!"), bar("Zqtt Kiri!")]).pics, [null, null]);
  const again = namesInBars([bar("Zqtt Kiri!")], words);
  assert_(sameName(again.pics[0]!, pics[0]!) > SAME_NAME);
  // The words may come after the name, with no space in between.
  const after = namesInBars(["Kiri", "Sena", "Milo"].map((w) => bar(`${w}gwxz`)));
  assert_(sameName(after.pics[0]!, pics[0]!) > SAME_NAME, `${after.pics[0]!.w} ${sameName(after.pics[0]!, pics[0]!)}`);
});

Deno.test("names in the bars: a tag that everybody has stays with the words, and the name is still the same", () => {
  const { pics } = namesInBars(["XO Kiri", "XO Sena", "XO Milo"].map((w) => bar(`Zqtt ${w}!`))), alone = namesInBars(["Kiri", "Sena"].map((w) => bar(`Zqtt ${w}!`))).pics[0]!;
  assert_(sameName(pics[0]!, alone) > SAME_NAME);
  const known = namesInBars(["XO Kiri", "XO Sena"].map((w) => bar(`Zqtt ${w}!`)), namesInBars(["Kiri", "Sena"].map((w) => bar(`Zqtt ${w}!`))).words).pics[0]!;
  assert_(known.w > alone.w + 15, "an earlier match says where the name starts: the tag comes back");
  assert_(sameName(known, alone) > SAME_NAME, "with or without its tag, it is them");
  assert_(sameName(known, pics[1]!) < 0.75);
});

/** The same words twice, a little aside: a bar seen while it came in. */
const twice = (text: string) => {
  const a = bar(text), out = new Float32Array(a.length);
  for (let q = 0; q < a.length; q++) out[q] = (a[q] + (q % ROWS < ROWS - 3 ? a[q + 3 * ROWS + 3] ?? 22 : 22)) / 2;
  return out;
};

Deno.test("names in the bars: one that was badly seen does not say where the names of the others start", () => {
  const who = ["Kiri", "Sena", "Milo", "Sena"], { pics, words } = namesInBars(who.map((w, i) => (i === 2 ? twice : bar)(`Zqtt ${w}!`)));
  assert_(words !== null && Math.abs(words.pre - wide("Zqtt ", 15.8)) < 5, `${words?.pre} for ${wide("Zqtt ", 15.8)}`);
  for (const i of [0, 1, 3]) assert_(Math.abs(pics[i]!.w - wide(who[i], 15.8)) < 6, `${who[i]}: ${pics[i]!.w} for ${wide(who[i], 15.8)}`);
  // Nothing in common on either side: there are words in every language, so these bars say nothing, and an earlier match does.
  for (const l of [[twice("Zqtt Kiri!"), bar("Zqtt Sena!")], [bar("Zqtt Kiri!"), bar("Wbno Sena")]]) {
    const bad = namesInBars(l, words);
    assertEquals([bad.own, bad.words], [null, words]);
  }
});

Deno.test("names in the bars: two players whose names start alike, splatted more than the others, do not move where names start", () => {
  // The same two names say the same thing once, however many times they come; a spot on one letter does not make another name of it.
  const spot = bar("Zqtt Kirima!"), at = letters(spot)!;
  for (let u = 0; u < 5; u++) for (let v = 8; v < 18; v++) spot[(at[1] - 30 + u) * ROWS + v] = 235;
  const who = ["Kirilo", "Kirima", "Kirilo", "Kirima", "Kirima", "Kirilo", "Sena"], { pics, words } = namesInBars(who.map((w, i) => (i === 4 ? spot : bar(`Zqtt ${w}!`))));
  assert_(Math.abs(words!.pre - wide("Zqtt ", 15.8)) < 5 && words!.post < 14, JSON.stringify(words));
  pics.forEach((p, i) => assert_(Math.abs(p!.w - wide(who[i], 15.8)) < 6, `${who[i]}: ${p!.w} for ${wide(who[i], 15.8)}`));
});

Deno.test("names in the bars: last letters that end alike are whole letters of the names all the same", () => {
  // Two letters drawn alike on their right side and not on the other: what two bars share stops in the middle of a letter, and a name does not.
  const abc = [..."abcdefghijklmnopqrstuvwxyz"].filter((c) => [0, 1, 2].every((x) => glyph(c).some((v, i) => v && i % 3 === x))), right = (c: string) => glyph(c).filter((_, i) => i % 3 === 2).join(), left = (c: string) => glyph(c).filter((_, i) => i % 3 !== 2);
  const alike = abc.flatMap((a, i) => abc.slice(i + 1).flatMap((b) => (right(a) === right(b) && left(a).filter((v, k) => v !== left(b)[k]).length > 3 ? [[a, b]] : [])));
  assert_(alike.length > 2, String(alike.length));
  const mark = namesInBars([bar("Zqtt Kirix!"), bar("Zqtt Senao!"), bar("Zqtt Mild!")]).words!.post;
  for (const [a, b] of alike) {
    const { words } = namesInBars([bar(`Zqtt Kir${a}!`), bar(`Zqtt Sena${b}!`)]);
    // Either letters too much alike to be told apart, or not the same ones: never a part of one.
    assert_([0, wide("a", 15.8)].some((w) => Math.abs(words!.post - mark - w) <= 1.5), `${a}${b}: ${words!.post}, with ${mark} for what follows the names`);
  }
});

Deno.test("the words around the names: what most matches said, and one that was wrong is forgotten", () => {
  let seen = remember(null, { pre: 80, post: 7 });
  assertEquals(recall(seen), { pre: 80, post: 7 });
  // A match badly read, whichever comes first.
  for (const own of [{ pre: 0, post: 7 }, { pre: 80, post: 0 }]) assertEquals([recall(remember(seen, own)), recall(remember(remember(null, own), { pre: 80, post: 7 }))], [{ pre: 80, post: 7 }, { pre: 80, post: 7 }]);
  // A team that shares a tag, several matches in a row, then the game in another language.
  for (let i = 0; i < 3; i++) seen = remember(seen, { pre: 81, post: 7 });
  for (let i = 0; i < 3; i++) seen = remember(seen, { pre: 104, post: 7 });
  assertEquals(recall(seen), { pre: 81, post: 7 });
  for (let i = 0; i < 9; i++) seen = remember(seen, { pre: 0, post: 75 });
  assertEquals([recall(seen), seen!.pre.length <= 9], [{ pre: 0, post: 75 }, true]);
  // Nothing said, or what an older version had kept.
  assertEquals([recall(remember(seen, null)), recall(null), recall({ pre: 80, post: 0 }), recall({ pre: ["x"], post: [] })], [{ pre: 0, post: 75 }, null, null, null]);
});

/** The opened map: dark cards, the names on them, and the special drawn with the ink of the team. */
function map(kind: "cast" | "own", names: (string | null)[], inks: number[][]) {
  const px = page(1280, 720, 130);
  CARDS[kind].forEach(({ x, y }, i) => {
    if (names[i] === null) return;
    for (let v = y - 11; v < y + 61; v++) for (let u = x - 20; u < x + 225; u++) for (let k = 0; k < 3; k++) px[(Math.round(v) * 1280 + Math.round(u)) * 4 + k] = 24;
    write(px, 1280, names[i]!, x + 2, y, 18);
    const ink = inks[kind === "own" ? 0 : i < 4 ? 0 : 1];
    for (let v = -9; v <= 9; v++) for (let u = -9; u <= 9; u++) for (let k = 0; k < 3; k++) px[(Math.round(y + 42 + v) * 1280 + Math.round(x + 82.5 + u)) * 4 + k] = ink[k];
  });
  return px;
}
const TEAM = ["Kiri", "Sena", "Ora", "Milo"], THEIRS = ["Vex", "Juno", "Tal", "Rhea"], ORANGE = [240, 120, 20], BLUE = [40, 60, 230];

Deno.test("names on the opened map: the eight a spectator sees, on the side of their ink, and the four of a player", () => {
  const cast = map("cast", [...TEAM, ...THEIRS], [ORANGE, BLUE]);
  assertEquals(cardsIn(cast)?.kind, "cast");
  const c = new Cards(), inks: [number, number, number][] = [[230, 110, 30], [50, 50, 220]];
  c.add(cast, inks);
  c.back();
  const bars = namesInBars([...TEAM, ...THEIRS].map((w) => bar(`Zqtt ${w}!`))).pics;
  c.names(null).forEach((p, k) => assert_(p && sameName(p, bars[k]!) > SAME_NAME, `${k}: ${p && sameName(p, bars[k]!)}`));
  // Seen from the other team, the cards change sides; the ink does not.
  const back = new Cards();
  back.add(map("cast", [...THEIRS, ...TEAM], [BLUE, ORANGE]), inks);
  back.back();
  assert_(sameName(back.names(null)[0]!, bars[0]!) > SAME_NAME);
  // A player's own map: the others left, up and right in the order of the strip, and themselves.
  const own = new Cards();
  own.add(map("own", ["Sena", "Ora", "Milo", "Kiri"], [ORANGE]));
  own.back();
  const four = own.names(0);
  assertEquals(four.map(Boolean), [true, true, true, true, false, false, false, false]);
  [0, 1, 2, 3].forEach((k) => assert_(sameName(four[k]!, bars[k]!) > SAME_NAME, String(k)));
  assert_(sameName(own.names(2)[2]!, bars[0]!) > SAME_NAME, "the third one is the one whose map it is");
});

Deno.test("the opened map counts once the match is seen again behind it: what comes after its end has cards and names on it too", () => {
  const c = new Cards(), own = map("own", ["Sena", "Ora", "Milo", "Kiri"], [ORANGE]), four = () => c.names(0).map((p) => p?.w ?? null);
  for (let i = 0; i < 6; i++) assertEquals(c.add(own), "own");
  assertEquals(c.names(0), Array(8).fill(null), "the match may be over");
  c.back();
  const seen = four();
  assertEquals(seen.map(Boolean), [true, true, true, true, false, false, false, false]);
  // Over: the battles of the day, page after page, then another match.
  const pages = [map("own", ["Vex", "Tal", "Rhea", "Juno"], [BLUE]), map("cast", [...THEIRS, ...TEAM], [BLUE, ORANGE])];
  for (let i = 0; i < 60; i++) c.add(pages[i % 2]);
  assertEquals(four(), seen);
  assert_(c.wait.length <= 160, "a page left open for an hour does not fill the memory");
  c.back(false);
  assertEquals([four(), c.wait.length], [seen, 0]);
});

Deno.test("a picture of the game that is not the opened map says nothing", () => {
  assertEquals(cardsIn(page(1280, 720, 130)), null);
  assertEquals(cardsIn(page(1280, 720, 10)), null);
  const noise = page(1280, 720);
  let n = 7;
  for (let i = 0; i < noise.length; i++) if (i % 4 !== 3) noise[i] = (n = (n * 1103515245 + 12345) % 2147483648) % 256;
  assertEquals(cardsIn(noise), null);
  assertEquals(letters(lineAt(page(300, 40), 300, 10, 5, 1, 280)), null);
});

Deno.test("two who go down together: the other times their name is written say which one each bar is about", () => {
  // Juno (5) and Rhea (7) go down a tenth of a second apart: the closest fall gave each bar to the other one.
  const down: [number, number][][] = [[], [], [], [], [], [[40.1, 47], [90, 97]], [[20, 26]], [[40, 47.2]]], L = 300;
  const kills: [number, number | null][] = [[20.2, 6], [40.1, 7], [40.4, 5], [90.1, 5]], words = kills.map(([t], i) => ({ t: t - L, line: bar(`Zqtt ${["Tal", "Juno", "Rhea", "Juno"][i]}!`) }));
  const said = namesOf({ words }, { kills, who: 0, L, down }), as = (k: number, name: string) => sameName(said.tags[k]!, namesInBars([bar(`Zqtt ${name}!`), bar("Zqtt Kiri!")]).pics[0]!);
  assertEquals(said.kills.map(([, k]) => k), [6, 5, 7, 5]);
  assertEquals(said.tags.map(Boolean), [false, false, false, false, false, true, true, true]);
  assert_(as(5, "Juno") > SAME_NAME && as(7, "Rhea") > SAME_NAME && as(7, "Juno") < 0.75, `${as(5, "Juno")} ${as(7, "Rhea")}`);
  // Nothing says which of the two it is: better no name than the same one twice.
  const twice = kills.slice(1, 3).map(([t], i) => ({ t: t - L, line: bar(`Zqtt ${["Juno", "Juno"][i]}!`) })).concat([{ t: 20.2 - L, line: bar("Zqtt Tal!") }]);
  assertEquals(namesOf({ words: twice }, { kills: kills.slice(0, 3), who: 0, L, down: down.map((l, k) => (k === 5 ? l.slice(0, 1) : l)) }).tags.map(Boolean), [false, false, false, false, false, false, true, false]);
});

Deno.test("ink is not the ground of a card, however strong its colour: neither words over it nor the bar of the judges are names", () => {
  // Strong inks have a colour or two with no light at all: only a card is dark in all three (1.9.7).
  for (const [k, ink] of [ORANGE, BLUE, [235, 70, 20], [20, 25, 150]].entries()) for (const kind of /** @type {const} */ (["cast", "own"] as const)) {
    const px = page(1280, 720);
    for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = ink[i % 4];
    CARDS[kind].forEach(({ x, y }, i) => write(px, 1280, TEAM[i % 4], x + 2, y, 18));
    assertEquals([k, kind, cardsIn(px)?.kind ?? null, mapOpen(px)], [k, kind, null, false]);
  }
});

Deno.test("each of the eight gets one name: from the cards first, else the one the bars say most", () => {
  const p = namesInBars([...TEAM, ...THEIRS].map((w) => bar(`Zqtt ${w}!`))).pics as Pic[], cards = Array(8).fill(null);
  cards[1] = p[1];
  const out = eightNames(cards, [[4, p[4]], [5, p[5]], [4, p[4]], [4, p[6]], [1, p[0]], [7, null]]);
  assertEquals(out.map((x) => (x ? p.indexOf(x) : null)), [null, 1, null, null, 4, 5, null, null]);
  assert_(show(p[0]) > 100 && p[0].px.length < 1700 && ROWS === 26);
});
