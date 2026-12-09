import { assertEquals } from "./_assert.ts";
import { awardDict, medalsOf, medalSummary } from "../app/analyze/medals.ts";
import { row } from "./fixtures/rows.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Localizer } from "../app/lexicon/localize.ts";

// Names as the game text gives them (CommonMsg/VS/VSAwardName), English and French.
const EN = {
  FirstSplat: "First Splat!", Kill: "#1 Enemy Splatter", GachihokoHold: "#1 Rainmaker Carrier",
  GachiyaguraInvasion: "#1 Score Booster", GachiasariInvasion: "#1 Score Booster", GachihokoInvasion: "#1 Score Booster",
  GachiareaFrontHold: "#1 Splat Zone Guard", GachiareaFrontHold2: "#2 Splat Zone Guard",
};
const FR = { FirstSplat: "Prix de la 1re victime", GachiareaFrontHold: "№ 1 en Défense de zone", Kill: "№ 1 pour liquider" };
const dict = awardDict([EN, FR]);

Deno.test("medals: the objective ones and the first splat, told by name in any language loaded", () => {
  assertEquals(medalsOf([{ name: "First Splat!", gold: true }, { name: "#1 Enemy Splatter", gold: true }], dict), { objective: false, firstKo: true });
  assertEquals(medalsOf([{ name: "№ 1 en Défense de zone", gold: true }], dict), { objective: true, firstKo: false });
  assertEquals(medalsOf([{ name: "#1 Score Booster", gold: true }], dict), { objective: true, firstKo: false });
  assertEquals(medalsOf([{ name: "#2 Splat Zone Guard", gold: false }], dict), { objective: false, firstKo: false }, "only the #1");
  assertEquals(medalsOf([{ name: "Un nom inconnu", gold: true }], dict), { objective: false, firstKo: false });
});

Deno.test("medal summary: win % when you make the first splat, objective medals per rule, presences only", () => {
  const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 18, i * 6)).toISOString();
  const rows = [
    ...Array.from({ length: 6 }, (_, i) => row(at(i), i < 5 ? "win" : "loss", { rule: "tower", awards: [{ name: "First Splat!", gold: true }] })),
    ...Array.from({ length: 4 }, (_, i) => row(at(10 + i), "loss", { rule: "tower", awards: [{ name: "#1 Score Booster", gold: true }] })),
    row(at(20), "win", { rule: "zones", awards: [] }),
  ];
  const s = medalSummary(rows, dict);
  assertEquals([s.firstKo.wins, s.firstKo.losses], [5, 1]);
  assertEquals([s.overall.wins, s.overall.losses], [6, 5]);
  assertEquals(s.objective, [{ rule: "zones", matches: 1, with: 0 }, { rule: "tower", matches: 10, with: 4 }]);
});

Deno.test("the repo keeps each language's medal names and merges them", () => {
  const repo = new Repo(openDb(":memory:"));
  repo.setMeta("awards:en-US", JSON.stringify({ at: "2026-12-09T00:00:00Z", names: EN }));
  repo.setMeta("awards:fr-FR", JSON.stringify({ at: "2026-12-09T00:00:00Z", names: FR }));
  const d = awardDict(repo.awardTables());
  assertEquals(medalsOf([{ name: "Prix de la 1re victime", gold: true }], d).firstKo, true);
  assertEquals(medalsOf([{ name: "#1 Rainmaker Carrier", gold: true }], d).objective, true);
});

Deno.test("a medal named the same in every mode takes the name of the match's mode where a language tells them apart", () => {
  // In Russian (only there), the Score Booster and Record-Score medals have one name per mode.
  const RU = { GachiyaguraInvasion: "ru-tower", GachiasariInvasion: "ru-clams", GachihokoInvasion: "ru-rainmaker", FirstSplat: "ru-first" };
  const repo = new Repo(openDb(":memory:"));
  repo.setMeta("awards:en-US", JSON.stringify({ at: "2026-12-09T00:00:00Z", names: EN }));
  repo.setMeta("awards:ru-RU", JSON.stringify({ at: "2026-12-09T00:00:00Z", names: RU }));
  const ru = new Localizer(repo.lexicon(), "ru-RU");
  const booster = [{ name: "#1 Score Booster", gold: true }];
  for (const [rule, name] of [["clams", "ru-clams"], ["tower", "ru-tower"], ["rainmaker", "ru-rainmaker"]] as const) {
    assertEquals(ru.awardList(booster, rule).map((a) => [a.name, a.kind]), [[name, "objective"]], rule);
  }
  assertEquals(ru.awardList([{ name: "First Splat!", gold: true }], "clams")[0].name, "ru-first");
});
