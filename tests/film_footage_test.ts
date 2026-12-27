import { assertEquals } from "./_assert.ts";
import { footage } from "../app/ui/js/footage.js";
import { killer } from "../app/ui/js/views/film_parts.js";

const names = (w: number | "top") => `n${w}`;

Deno.test("which recording shows a moment: the one being watched first, then one that does", () => {
  const d = { duration: 300, video: { plays: true, id: "own", at: 12 }, views: [{ who: 5, id: "ana", segs: [[0, 100, 50], [120, 200, 200]] }, { who: "top", id: "top", segs: [[0, 60, 0]] }] }, f = footage(d, { me: 3, name: names }), ana = f.all[1];
  assertEquals([f.all.map((v) => [v.who, v.clip.id, v.clip.name]), f.long.length], [[[3, "own", "n3"], [5, "ana", "n5"], ["top", "top", "ntop"]], 3]);
  assertEquals([f.at(60)?.id, f.at(60, ana)?.id, f.at(170, ana)?.id, f.at(230, ana)?.id], ["own", "ana", "own", "ana"]);
  assertEquals(footage({ duration: 300, video: { plays: false, id: "flv", at: 0 }, views: [] }, { me: 0 }).all, []);
  // One recording alone has no name on it.
  assertEquals(footage({ duration: 300, video: { plays: true, id: "own", at: 0 } }, { me: 0, name: names }).all[0].clip.name, null);
  // A replay that does not hold that time is opened at the nearest it has.
  assertEquals(footage({ duration: 300, views: [d.views[0]] }, { me: 3 }).at(20, ana)?.id, "ana");
});

Deno.test("the few seconds OBS saved: only what they hold", () => {
  const d = { duration: 300, views: [{ who: 2, id: "a", clip: true, segs: [[0, 20, 40]] }, { who: 2, id: "b", clip: true, segs: [[4, 20, 0]] }] }, f = footage(d, { me: 2, name: names });
  assertEquals([f.long.length, f.at(50)?.id, f.at(8)?.id, f.at(100), f.at(100, f.all[0])], [0, "a", "b", null, null]);
  const cut = f.part({ from: 52, to: 62.5, t: 60 }, { marks: [{ t: 60 }] })!;
  assertEquals([cut.from, Math.round(cut.to * 10) / 10, cut.t, cut.clip.id, cut.clip.marks], [52, 59.9, 60, "a", [{ t: 60 }]]);
  assertEquals([f.part({ from: 37, to: 47 })!.from, f.part({ from: 59.5, to: 70 }), f.part({ from: 100, to: 110 })], [40, null, null]);
});

Deno.test("who put a player down, when somebody filmed the one who did", () => {
  const film = { who: [3, 1, 0, 2, 7, 5, 4, 6], eyes: { kills: [[50, 4]] } }, d = { players: [{ ord: 3, isSelf: true }], film, own: true, duration: 300, views: [{ who: 5, eyes: { gauge: [], kills: [[20.6, 0], [80, 2]] }, segs: [[0, 100, 0]] }, { who: "top", eyes: null, segs: [] }] };
  // Theirs on one of yours, nobody filmed, theirs on another, yours on one of theirs.
  assertEquals([killer(d, 0, 20), killer(d, 0, 60), killer(d, 2, 79.5), killer(d, 4, 50), killer(d, 5, 20)], [5, null, 5, 3, null]);
});
