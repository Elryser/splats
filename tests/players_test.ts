import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Localizer } from "../app/lexicon/localize.ts";
import { playerDetail, searchPlayers, weaponList } from "../app/analyze/players.ts";
import { localizeMatch } from "../app/analyze/localize_payload.ts";

const fx = generateFixtures(42);
const repo = new Repo(openDb(":memory:"));
repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000" });
for (const v of fx.battles.values()) repo.insertMatch(normalizeVs(v, "acc"));
const en = new Localizer(repo.lexicon(), "en-US");
const someone = [...fx.battles.values()][0].detail.myTeam.players.find((p) => !p.isMyself)!;

Deno.test("player search finds by name, tag and title", () => {
  const byName = searchPlayers(repo, "acc", someone.name.slice(0, 3).toLowerCase());
  assertEquals(byName.some((p) => p.name === someone.name), true);
  const hit = byName.find((p) => p.name === someone.name)!;
  assertEquals(hit.encounters, hit.with + hit.against);
  assertEquals(hit.encounters > 0, true);
  assertEquals(searchPlayers(repo, "acc", `#${someone.nameId}`).some((p) => p.nameId === someone.nameId), true);
  assertEquals(searchPlayers(repo, "acc", "Fresh Squid").length > 0, true);
  assertEquals(searchPlayers(repo, "acc", "Demo").some((p) => p.name === "Demo" && p.nameId === "0000"), false);
  assertEquals(searchPlayers(repo, "acc", " "), []);
});

Deno.test("player search escapes like wildcards", () => {
  assertEquals(searchPlayers(repo, "acc", "%"), []);
  assertEquals(searchPlayers(repo, "acc", "_"), []);
});

Deno.test("player detail splits with and against", () => {
  const hit = searchPlayers(repo, "acc", someone.name).find((p) => p.name === someone.name)!;
  const d = playerDetail(repo, "acc", hit.id, en)!;
  assertEquals(d.name, someone.name);
  assertEquals(d.with.n + d.against.n <= hit.encounters, true);
  assertEquals(d.with.wins + d.with.losses, d.with.n);
  assertEquals(d.weapons.reduce((s, w) => s + w.n, 0), hit.encounters);
  assertEquals(d.matches.length, hit.encounters);
  assertEquals(["with", "against"].includes(d.matches[0].side), true);
  assertEquals(playerDetail(repo, "acc", "nobody", en), null);
});

// 1.3.16: the player page shows your matches together in pages (10, 20 or 50): all of them, newest first.
Deno.test("player detail lists every match met together, newest first", () => {
  const names = new Set([...fx.battles.values()].flatMap((v) => [...v.detail.myTeam.players, ...v.detail.otherTeams.flatMap((t) => t.players)])
    .filter((p) => !p.isMyself).map((p) => p.name));
  const most = [...names].flatMap((n) => searchPlayers(repo, "acc", n)).sort((a, b) => b.encounters - a.encounters)[0];
  assertEquals(most.encounters > 20, true, `${most.encounters}`);
  const d = playerDetail(repo, "acc", most.id, en)!;
  assertEquals(d.matches.length, most.encounters);
  assertEquals(d.matches.every((m, i) => i === 0 || d.matches[i - 1].playedAt >= m.playedAt), true);
});

Deno.test("weapon list counts my matches per weapon", () => {
  const ws = weaponList(repo, "acc", en);
  assertEquals(ws[0].name, ".52 Gal");
  assertEquals(ws.reduce((s, w) => s + w.n, 0), 260);
});

Deno.test("match payload is localized", () => {
  const m = repo.getMatch("acc", normalizeVs([...fx.battles.values()][0], "acc").key)!;
  repo.upsertNames("fr-FR", [{ kind: "weapon", key: m.self.weaponId, name: "Calibre 2000" }, { kind: "stage", key: m.stageId, name: "Map FR" }]);
  repo.upsertImages([{ kind: "weapon", key: m.self.weaponId, img: "weapon_illust/x_0.png" }]);
  const out = localizeMatch(m, new Localizer(repo.lexicon(), "fr-FR"));
  assertEquals(out.stageName, "Map FR");
  const self = out.players.find((p) => p.isSelf)!;
  assertEquals([self.weaponName, self.weaponImg], ["Calibre 2000", "/img/weapon_illust/x_0.png"]);
  assertEquals(self.gear.head.main.name, "Opening Gambit");
  assertEquals(self.gear.head.main.img, null);
});
