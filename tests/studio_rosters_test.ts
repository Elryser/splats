import { assertEquals } from "./_assert.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import { MIN_MAPS, rosterOf } from "../app/studio/rosters.ts";
import { emptyShow, patchShow, SCENES, setScene, swap } from "../app/studio/show.ts";
import { gearText } from "../app/studio/studio_api.ts";

// 1.7: who plays, before a set; the two sides that change places; the gear in one line.
const row = (name: string, day: number, over: Partial<TeamRow> = {}) => ({
  key: `k${day}`, outcome: "win", rule: "zones", mode: "private", durationSec: 300, playedAt: `2026-12-${String(day).padStart(2, "0")}T20:00:00Z`, team: "other1", isSelf: false, uid: name, name, nameId: null,
  weaponId: "w1", weaponName: "Splattershot", specialId: null, specialName: null, kills: 8, assists: 2, deaths: 5, specials: 3, paint: 900, ...over,
}) as TeamRow;
const rows = [1, 2, 3, 4, 5].flatMap((d) => [row("Sora", d, { kills: d }), row("Rin", d, { weaponId: d < 3 ? "w2" : "w1", weaponName: d < 3 ? "Roller" : "Splattershot" }), ...(d === 5 ? [row("Taro", 5), row("Bloop", 5)] : [row("Ancien", d)])]);
const base = { rows, auto: true, typed: [], starters: [], playing: [] };

Deno.test("the players of the latest battle, with their weapons, and what they do once five maps are known", () => {
  assertEquals(MIN_MAPS, 5);
  assertEquals(rosterOf(base).map((p) => [p.name, p.weapons.map((w) => w.weaponId), p.kills, p.deaths]), [
    ["Sora", ["w1"], 3, 5], ["Rin", ["w1", "w2"], 8, 5], ["Taro", ["w1"], null, null], ["Bloop", ["w1"], null, null],
  ]);
});

Deno.test("names given by hand first, then those who play this set, then the starters; an unknown one keeps its name", () => {
  const names = (o: Partial<typeof base>) => rosterOf({ ...base, ...o } as Parameters<typeof rosterOf>[0]).map((p) => p.name);
  const playing = [{ name: "Rin", weaponId: "w9", weaponName: "Charger" }] as never[];
  assertEquals([names({ typed: ["sora", "Nova"] as never[], playing }), names({ playing, starters: ["Taro"] as never[] }), names({ starters: ["Taro"] as never[] })], [["sora", "Nova"], ["Rin"], ["Taro"]]);
  // One wrong name put right: the three others stay in their place. Two teams that are not yours: only what is typed.
  assertEquals([names({ typed: ["", "Nova"] as never[] }), names({ auto: false, typed: ["", "Nova"] as never[] }), names({ auto: false })], [["Sora", "Nova", "Taro", "Bloop"], ["Nova"], []]);
  const [sora, nova] = rosterOf({ ...base, typed: ["sora", "Nova"] });
  assertEquals([sora.kills, nova.weapons, nova.kills], [3, [], null]);
  // The weapon of the map just played comes first, once.
  assertEquals(rosterOf({ ...base, playing })[0].weapons.map((w) => w.weaponId), ["w9", "w1", "w2"]);
  assertEquals(rosterOf({ ...base, rows: [] }), []);
});

Deno.test("the two new screens come after the five others, whose keys do not move; nothing counts down on the cover", () => {
  assertEquals([...SCENES], ["start", "live", "between", "pause", "end", "teams", "hide"]);
  const now = new Date("2026-12-22T20:00:00Z");
  assertEquals([setScene(emptyShow(), "hide", now, { min: 5 }).until, setScene(emptyShow(), "teams", now, { min: 5 }).until !== null], [null, true]);
});

Deno.test("the sides change places without touching the teams; the colours alone can be exchanged", () => {
  const s = patchShow(emptyShow(), { a: { name: "BH", color: "#111111", players: ["Sora", "", " Rin "] }, b: { name: "Eux", color: "#EEEEEE" }, casters: [{ name: "K", role: "voix", at: "@k" }] });
  assertEquals([s.a.players, s.casters[0]], [["Sora", "", "Rin"], { name: "K", role: "voix", at: "@k" }]);
  const x = swap(s, "sides"), c = swap(s, "colors");
  assertEquals([x.look.flip, x.a.name, x.a.color, swap(x, "sides").look.flip], [true, "BH", "#111111", false]);
  assertEquals([c.look.flip, c.a.name, c.a.color, c.b.color], [false, "BH", "#EEEEEE", "#111111"]);
});

Deno.test("the gear in one line: the heaviest ability first, mains and subs counted", () => {
  const p = (name: string) => ({ name, img: null });
  assertEquals(
    gearText({ weaponName: ".52 Gal", weaponImg: null, kit: ["Splash Wall", "Killer Wail 5.1"], pieces: [{ main: p("Gambit"), subs: [p("Jauge"), p("Jauge")] }, { main: p("Jauge"), subs: [p("Nage")] }] }),
    ".52 Gal (Splash Wall, Killer Wail 5.1) · Jauge (1 + 2), Gambit (1 + 0), Nage (0 + 1)",
  );
});

Deno.test("up to eight players: four who play, then the substitutes, typed or those of the team", () => {
  const s = patchShow(emptyShow(), { a: { players: ["Kiri", "Sena", "Vex", "Juno", "Ora", "Milo", "Tal", "Rhea", "One too many"] } });
  assertEquals(s.a.players, ["Kiri", "Sena", "Vex", "Juno", "Ora", "Milo", "Tal", "Rhea"]);
  const list = (o: Record<string, unknown>) => rosterOf({ ...base, ...o } as Parameters<typeof rosterOf>[0]).map((p) => `${p.name}${p.sub ? " (sub)" : ""}`);
  assertEquals(list({ typed: s.a.players }), ["Kiri", "Sena", "Vex", "Juno", "Ora (sub)", "Milo (sub)", "Tal (sub)", "Rhea (sub)"]);
  // The team's own: its starters, then its substitutes; whoever plays this set takes a starter's place.
  const four = { starters: ["Sora", "Rin", "Taro", "Bloop"], bench: ["Nova", "Pip"] };
  assertEquals(list(four), ["Sora", "Rin", "Taro", "Bloop", "Nova (sub)", "Pip (sub)"]);
  const playing = ["Sora", "Nova", "Taro", "Bloop"].map((name) => ({ name, weaponId: "w1", weaponName: "Splattershot" }));
  assertEquals(list({ ...four, playing }), ["Sora", "Nova", "Taro", "Bloop", "Rin (sub)", "Pip (sub)"]);
  // One substitute typed: only that one. Two teams that are not yours: only what is typed.
  assertEquals([list({ ...four, typed: ["", "", "", "", "", "Zed"] }), list({ ...four, auto: false, typed: ["", "", "", "", "Zed"] })], [["Sora", "Rin", "Taro", "Bloop", "Zed (sub)"], ["Zed (sub)"]]);
});
