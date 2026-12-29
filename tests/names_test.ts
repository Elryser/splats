import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { cleanPic } from "../app/film/pic.ts";
import { learnNames, nameOf } from "../app/film/names.ts";
import { pack, ROWS } from "../app/ui/js/vision/names.js";
import { metBefore } from "../app/film/met.ts";
import { Localizer } from "../app/lexicon/localize.ts";

/** A name as the game could write it: invented strokes, always the same for the same word. */
function pic(word: string, blur = 0) {
  const w = word.length * 9, line = new Float32Array(w * ROWS).fill(20);
  [...word].forEach((c, i) => {
    let n = c.charCodeAt(0) * 7919;
    for (let b = 0; b < 6; b++) {
      n = (n * 48271 + 11) % 2147483647;
      const x = i * 9 + ((n >> 8) % 7), y = 4 + ((n >> 14) % 14);
      for (let k = 0; k < 6; k++) for (const [u, v] of (n >> 20) % 2 ? [[x, y + k], [x + 1, y + k]] : [[Math.min(w - 1, x + (k >> 1)), y], [Math.min(w - 1, x + (k >> 1)), y + 1]]) if (v < ROWS && u < w) line[u * ROWS + v] = 235 - blur * ((u + v) % 3) * 30;
    }
  });
  return pack(line, 0, w);
}
const film = () => ({ v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: Array.from({ length: 8 }, () => []), ready: Array.from({ length: 8 }, () => []), counts: null, hold: [[], []], blind: [], ink: [null, null], eyes: null, check: { covered: 1, seen: 0, of: 0, off: 0 } });

Deno.test("a name written on the screen: only a small picture of letters gets in", () => {
  const p = pic("Kiri");
  assertEquals(cleanPic(p), p);
  for (const bad of [null, {}, { w: 0, px: "" }, { w: 36, px: "abc" }, { ...p, w: 37 }, { ...p, px: `${p.px.slice(0, -1)}<` }, { w: 900, px: p.px }]) assertEquals(cleanPic(bad), null);
});

Deno.test("names are learned from the history: after two matches, and never when the same picture goes with two people", async () => {
  const { repo } = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  learnNames(repo, "m1", [{ name: "Kiri", pic: pic("Kiri") }, { name: "Sena", pic: pic("Mask") }]);
  assertEquals(nameOf(repo.namePics(), pic("Kiri")), null, "once is not enough");
  learnNames(repo, "m1", [{ name: "Kiri", pic: pic("Kiri", 1) }]);
  assertEquals(nameOf(repo.namePics(), pic("Kiri")), null, "the same match again says nothing more");
  learnNames(repo, "m2", [{ name: "Kiri", pic: pic("Kiri", 1) }, { name: "Milo", pic: pic("Mask") }]);
  assertEquals(nameOf(repo.namePics(), pic("Kiri", 1)), "Kiri");
  // A stream that hides the names: "Mask" stands for whoever comes.
  learnNames(repo, "m3", [{ name: "Sena", pic: pic("Mask") }]);
  learnNames(repo, "m4", [{ name: "Sena", pic: pic("Mask") }]);
  assertEquals(nameOf(repo.namePics(), pic("Mask")), null);
  // The player says who it is: that settles it.
  learnNames(repo, "w-1", [{ name: "Ora", pic: pic("Mask") }], true);
  assertEquals(nameOf(repo.namePics(), pic("Mask")), "Ora");
  // A picture that cannot be this name: far too wide for two letters.
  learnNames(repo, "w-1", [{ name: "Xo", pic: pic("Longname") }], true);
  assertEquals(nameOf(repo.namePics(), pic("Longname")), null);
});

Deno.test("matches watched: a name typed once is found again in the others, and shown as it is written until then", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const call = async (path: string, body?: unknown) => {
  const r = await handle(new Request(`http://127.0.0.1:47330${path}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-splats": "1" } }), app, 47330, { readOnly: false });
  return { status: r.status, d: await r.json() };
  };
  const tags = (l: (string | null)[]) => l.map((w) => (w ? pic(w) : null)), base = { title: "", duration: 300, turf: false, kind: "zones", weapons: Array(8).fill(null), who: 0, film: film() };
  const a = (await call("/api/watched", { ...base, tags: tags([null, "Kiri", null, null, "Sena", null, null, null]) })).d.key, b = (await call("/api/watched", { ...base, tags: tags(["Sena", null, null, null, null, null, "Kiri", null]) })).d.key;
  const seats = async (k: string) => (await call(`/api/film/${k}`)).d.players as { name: string; tag?: unknown }[];
  assertEquals((await seats(a)).map((p) => [p.name, !!p.tag]), [["", false], ["", true], ["", false], ["", false], ["", true], ["", false], ["", false], ["", false]]);
  await call(`/api/watched/${a}`, { names: ["", "Kiri", "", "", "", "", "", ""] });
  assertEquals((await seats(a))[1], { ...(await seats(a))[1], name: "Kiri" });
  assertEquals((await seats(b)).map((p) => p.name), ["", "", "", "", "", "", "Kiri", ""]);
  // Nobody typed Kiri in the second match nor followed them there; the first one has a page for them.
  const c = (await call("/api/watched", { ...base, tags: tags([null, null, null, "Kiri", null, null, null, null]) })).d.key;
  assertEquals((await seats(c))[3].name, "Kiri");
  assertEquals((await call("/api/films/names", { tags: tags(["Kiri", "Sena", null, null, null, null, null, null]) })).d.names, ["Kiri", null, null, null, null, null, null, null]);
  const { d } = await call("/api/pros");
  assert_(d.players.some((p: { name: string }) => p.name === "Kiri"));
});

Deno.test("somebody met again: how many times, on which side, how it ended, and their weapon of most of these", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const acc = app.accountId!, loc = new Localizer(app.repo.lexicon(), "fr-FR"), all = app.repo.allMatches({ accountId: acc }), seats = all.flatMap((m) => app.repo.seats(acc, m.key).filter((s) => !s.isSelf).map((s) => ({ ...s, m })));
  const count = new Map<string, number>();
  for (const s of seats) count.set(s.name, (count.get(s.name) ?? 0) + 1);
  const name = [...count].sort((a, b) => b[1] - a[1]).map(([n]) => n).find((n) => new Set(seats.filter((s) => s.name === n).map((s) => s.uid)).size === 1)!, of = seats.filter((s) => s.name === name);
  const [met, nobody, empty] = metBefore(app.repo, acc, [name, "Nobody at all", ""], loc);
  assertEquals([nobody, empty], [null, null]);
  assertEquals([met!.n, met!.mates, met!.won, met!.lost, met!.uid], [of.length, of.filter((s) => s.team === "mine").length, of.filter((s) => s.m.outcome === "win").length, of.filter((s) => s.m.outcome === "loss").length, of[0].uid]);
  assertEquals(met!.at, of.map((s) => s.m.playedAt).sort().at(-1));
  assert_(!!met!.weapon?.name && of.some((s) => loc.name("weapon", s.weaponId, "") === met!.weapon!.name));
});
