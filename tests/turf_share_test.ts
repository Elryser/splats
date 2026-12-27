import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { MIGRATIONS, openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { buildModeSummary } from "../app/analyze/mode_summary.ts";
import { turfShare } from "../app/analyze/turf.ts";
// deno-lint-ignore no-explicit-any
const { territory, scoresOf } = await import("../app/ui/js/duel.js") as any;

const infos = [...generateFixtures(42).battles.values()], matches = infos.map((v) => normalizeVs(v, "acc"));
function repoOf(list = matches) {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
  for (const m of list) repo.insertMatch(m);
  return repo;
}

Deno.test("turf: the share of the ground of both teams is read, kept, and given with the match", () => {
  const i = matches.findIndex((m) => m.mode === "turf"), d = infos[i].detail ?? infos[i], m = matches[i];
  // deno-lint-ignore no-explicit-any
  const raw = d as any, my = raw.myTeam.result.paintRatio, their = raw.otherTeams[0].result.paintRatio;
  assertEquals([m.myPaintRatio, m.theirPaintRatio], [my, their]);
  const repo = repoOf(), back = repo.getMatch("acc", m.key)!, row = repo.allMatches({ accountId: "acc", modes: ["turf"] }).find((x) => x.key === m.key)!;
  assertEquals([back.myPaintRatio, back.theirPaintRatio], [my, their]);
  assertEquals([row.myPaintRatio, row.theirPaintRatio], [my, their]);
  assertEquals(repo.allMatches({ accountId: "acc", rules: ["zones"] })[0].myPaintRatio, null);
});

Deno.test("turf: a database from before gets the column, and the archive fills it", () => {
  const repo = repoOf([{ ...matches.find((m) => m.mode === "turf")!, theirPaintRatio: null }]);
  const m = matches.find((x) => x.mode === "turf")!;
  repo.updateDerived(m);
  assertEquals(repo.getMatch("acc", m.key)!.theirPaintRatio, m.theirPaintRatio);
  assertEquals(MIGRATIONS.some((x) => x.includes("their_paint_ratio")), true);
});

Deno.test("turf: the average share, in wins and in losses, the best, and the narrowest win", () => {
  const row = (key: string, outcome: "win" | "loss" | "excluded", my: number | null, their: number | null) => ({ key, outcome, myPaintRatio: my, theirPaintRatio: their });
  const s = turfShare([row("a", "win", 0.56, 0.4), row("b", "win", 0.5, 0.498), row("c", "loss", 0.4, 0.52), row("d", "excluded", 0.9, 0), row("e", "win", null, null)])!;
  assertEquals([s.n, s.avg, s.wins, s.losses], [3, 0.4867, 0.53, 0.4]);
  assertEquals([s.best.key, s.best.share], ["a", 0.56]);
  assertEquals([s.closest!.key, s.closest!.gap], ["b", 0.002]);
  assertEquals(turfShare([row("e", "win", null, null)]), null);
  assertEquals(turfShare([row("c", "loss", 0.4, 0.52)])!.closest, null);
});

Deno.test("turf: the home page's Turf War part gets it, the other modes do not", () => {
  const repo = repoOf(), now = new Date(Math.max(...matches.map((m) => Date.parse(m.playedAt))));
  assertEquals(buildModeSummary(repo, "acc", "turf", now).share!.n > 0, true);
  assertEquals(buildModeSummary(repo, "acc", "anarchy", now).share, undefined);
});

Deno.test("turf: the band of a match follows the ground, and writes it with a decimal", () => {
  const m = { outcome: "win", rule: "turf", myScore: null, theirScore: null, myPaintRatio: 0.531, theirPaintRatio: 0.4127 };
  assertEquals(scoresOf(m), [{ v: 53.1, unit: "%" }, { v: 41.3, unit: "%" }]);
  assertEquals(territory(m)[0], Math.round(0.531 / (0.531 + 0.4127) * 1000) / 1000);
  assertEquals(scoresOf({ outcome: "loss", myScore: 41, theirScore: 100 }), [{ v: 41, unit: "" }, { v: 100, unit: "" }]);
  assertEquals(scoresOf({ outcome: "win", myScore: null, theirScore: null }), [null, null]);
});
