import { assertEquals } from "./_assert.ts";
import { datamineNames, refreshDatamine } from "../app/lexicon/datamine.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";

// Keys checked against a real SplatNet match: image names are sha256 of the internal names.
const TEXT = {
  "CommonMsg/Weapon/WeaponName_Main": { Shooter_Gravity_00: "Calibre 2000" },
  "CommonMsg/Weapon/WeaponName_Sub": { Wall: "Mur d'encre", Bomb_Curling_Rival: "-" },
  "CommonMsg/Weapon/WeaponName_Special": { SpMicroLaser: "Haut-perceur 5.1" },
  "CommonMsg/Gear/GearPowerName": { SquidMove_Up: "Turbo-calamar" },
  "CommonMsg/Gear/GearBrandName": { B00: "Kalamarus Rex" },
  "CommonMsg/Gear/GearName_Head": { HAP037: "Boucles d'oreilles maintenant ou jamais" },
  "CommonMsg/Gear/GearName_Clothes": { COP106: "Plastron octalien" },
  "CommonMsg/Gear/GearName_Shoes": { AMB022: "Talons hauts de tournée" },
  "CommonMsg/VS/VSAwardName": { FirstSplat: "Prix de la 1re victime", GachiareaFrontHold: "№ 1 en Défense de zone" },
};
const TABLES = {
  main: [{ Id: 50, __RowId: "Shooter_Gravity_00", Type: "Versus", Range: 13.3, SubWeapon: "Work/Gyml/Wall.spl__WeaponInfoSub.gyml", SpecialWeapon: "Work/Gyml/SpMicroLaser.spl__WeaponInfoSpecial.gyml" }, { Id: 2030, __RowId: "Charger_Long_00", Type: "Versus", Range: 31 },
    { Id: 2030, __RowId: "Charger_Long_Coop", Type: "Coop", Range: 99 }],
  sub: [{ Id: 4, __RowId: "Wall" }, { Id: 9, __RowId: "Bomb_Curling_Rival" }],
  special: [{ Id: 9, __RowId: "SpMicroLaser" }],
};

Deno.test("datamine names are keyed like SplatNet", async () => {
  const names = await datamineNames(TEXT, TABLES);
  const get = (kind: string, key: string) => names.find((n) => n.kind === kind && n.key === key)?.name;
  assertEquals(get("weapon", "V2VhcG9uLTUw"), "Calibre 2000");
  assertEquals(get("sub", "U3ViV2VhcG9uLTQ="), "Mur d'encre");
  assertEquals(get("special", "U3BlY2lhbFdlYXBvbi05"), "Haut-perceur 5.1");
  assertEquals(get("power", "087ffffe40c28a40a39dc4a577c235f4cc375540c79dfa8ede1d8b63a063f261"), "Turbo-calamar");
  assertEquals(get("brand", "9ec8a5b980418ad42b25a23ff7ed0417fa2dbd96d52976d55e33b2738a63aef5"), "Kalamarus Rex");
  assertEquals(get("gear", "d7aa6d63806dad3322fa7269141a2c96ad2cfd6ce8a5deb3f5316260c57ffe68"), "Boucles d'oreilles maintenant ou jamais");
  assertEquals(get("gear", "ea3e4c28f34bf804872e495fb2c5dbcf9455ee419e0e00732d1e109f7c14dcff"), "Plastron octalien");
  assertEquals(get("gear", "dd16afbe2fdbcc65f218fbf60771dc4f0441fe135458a8091c44e41783c6e3bf"), "Talons hauts de tournée");
  assertEquals(get("sub", "U3ViV2VhcG9uLTk="), undefined); // "-" placeholders are skipped
});

Deno.test("datamine refresh fills names once a week and keeps SplatNet's own names", async () => {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertNames("fr-FR", [{ kind: "weapon", key: "V2VhcG9uLTUw", name: "Calibre 2000 (SplatNet)" }]);
  const calls: string[] = [];
  const fetchJson = (url: string) => {
    calls.push(url);
    if (url.includes("/contents/")) return Promise.resolve([{ name: "1100", type: "dir" }, { name: "1200", type: "dir" }, { name: "x", type: "file" }]);
    if (url.endsWith("/EUfr.json")) return Promise.resolve(TEXT);
    if (url.endsWith("/1200/WeaponInfoMain.json")) return Promise.resolve(TABLES.main);
    if (url.endsWith("/1200/WeaponInfoSub.json")) return Promise.resolve(TABLES.sub);
    if (url.endsWith("/1200/WeaponInfoSpecial.json")) return Promise.resolve(TABLES.special);
    return Promise.reject(new Error(`unexpected ${url}`));
  };
  const now = new Date("2026-12-04T18:00:00Z");
  assertEquals(await refreshDatamine(repo, "fr-FR", fetchJson, now), true);
  const lex = repo.lexicon();
  assertEquals(lex.names.get("weapon|V2VhcG9uLTUw|fr-FR"), "Calibre 2000 (SplatNet)");
  assertEquals(lex.names.get("sub|U3ViV2VhcG9uLTQ=|fr-FR"), "Mur d'encre");
  // The game's weapon table: range and family of each weapon, for the composition analysis (1.3.8).
  assertEquals([...repo.weaponInfo()], [[50, { range: 13.3, family: "Shooter", sub: 4, special: 9 }], [2030, { range: 31, family: "Charger" }]]);
  // Its kit, for a weapon never met in a match; none for one the table does not say.
  assertEquals([repo.kitOf("nobody")("V2VhcG9uLTUw"), repo.kitOf("nobody")(btoa("Weapon-2030")), repo.kitOf("nobody")("?")], [{ subId: "U3ViV2VhcG9uLTQ=", specialId: "U3BlY2lhbFdlYXBvbi05" }, null, null]);
  const n = calls.length;
  assertEquals(await refreshDatamine(repo, "fr-FR", fetchJson, new Date("2026-12-08T18:00:00Z")), false);
  assertEquals(calls.length, n);
  // An install refreshed before 1.3.8 has no weapon table yet: it is fetched at once, not a week later.
  repo.setMeta("weaponInfo", "");
  assertEquals(await refreshDatamine(repo, "fr-FR", fetchJson, new Date("2026-12-08T19:00:00Z")), true);
  assertEquals(repo.weaponInfo().size, 2);
  assertEquals(await refreshDatamine(repo, "fr-FR", fetchJson, new Date("2026-12-12T18:00:00Z")), false, "a week from the last refresh");
  assertEquals(await refreshDatamine(repo, "fr-FR", fetchJson, new Date("2026-12-16T18:00:00Z")), true);
});

const setupNames = () => ({
  repo: new Repo(openDb(":memory:")),
  fetchJson: (url: string): Promise<unknown> => Promise.resolve(url.includes("/contents/") ? [{ name: "1200", type: "dir" }] : url.endsWith("/EUfr.json") ? TEXT : url.endsWith("Main.json") ? TABLES.main : url.endsWith("Sub.json") ? TABLES.sub : url.endsWith("Special.json") ? TABLES.special : []),
});

Deno.test("after a game update the names are read at once, then every day for three days: they are completed little by little", async () => {
  const { repo, fetchJson } = setupNames();
  const at = (d: string) => refreshDatamine(repo, "fr-FR", fetchJson, new Date(d));
  assertEquals([await at("2026-12-01T10:00:00Z"), await at("2026-12-02T10:00:00Z")], [true, false]);
  repo.setMeta("gameVersionAt", "2026-12-03T08:00:00.000Z");
  assertEquals([await at("2026-12-03T08:01:00Z"), await at("2026-12-03T20:00:00Z"), await at("2026-12-04T08:02:00Z")], [true, false, true]);
  assertEquals([await at("2026-12-05T08:03:00Z"), await at("2026-12-07T08:03:00Z"), await at("2026-12-12T08:03:00Z")], [true, false, true], "then once a week again");
});

Deno.test("datamine refresh keeps the medal names of the language", async () => {
  const repo = new Repo(openDb(":memory:"));
  const fetchJson = (url: string) => Promise.resolve(url.includes("/language/") ? TEXT : url.includes("api.github.com") ? [] : TABLES.main);
  await refreshDatamine(repo, "fr-FR", fetchJson, new Date("2026-12-09T00:00:00Z"));
  assertEquals(JSON.parse(repo.getMeta("awards:fr-FR")!).names.FirstSplat, "Prix de la 1re victime");
});
