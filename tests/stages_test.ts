import { assertEquals } from "./_assert.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Localizer, seedFromLocale } from "../app/lexicon/localize.ts";
import { isVsStage, stageList, stagePictures, versusTwin } from "../app/lexicon/stages.ts";
import { Schedules } from "../app/schedules/schedules.ts";
import { createApp } from "../app/app.ts";
import { prepPayload, savePrep } from "../app/team/prep_api.ts";
import { emptyShow, patchShow } from "../app/studio/show.ts";

// 1.7: the maps one can choose. splatoon3.ink mixes the maps of Salmon Run with the others: Big Run is played on maps
// of the same name ("Institut Calam'arts" twice), and "Plusieurs sites" is not a map at all.
const vs = (n: number) => btoa(`VsStage-${n}`), coop = (n: number) => btoa(`CoopStage-${n}`);
const LOCALE = { stages: {
  [coop(-1)]: { name: "Plusieurs sites" }, [coop(-999)]: { name: "" }, [coop(2)]: { name: "Bastion colimaçon" }, [coop(102)]: { name: "Institut Calam'arts" },
  [vs(13)]: { name: "Institut Calam'arts" }, [vs(15)]: { name: "Supermarché Cétacé" }, [vs(6)]: { name: "Casse Rascasse" },
} };
const base = () => new Repo(openDb(":memory:"));
/** An install from before 1.7: the names of Salmon Run are already in its base. */
const old = (repo: Repo) => repo.upsertNames("fr-FR", Object.entries(LOCALE.stages).map(([key, v]) => ({ kind: "stage", key, name: v.name })));

Deno.test("a versus map is told from one of Salmon Run by its id", () => {
  assertEquals([isVsStage(vs(1)), isVsStage(vs(26)), isVsStage(coop(102)), isVsStage(coop(-1)), isVsStage("S1"), isVsStage("%%")], [true, true, false, false, false, false]);
});

Deno.test("the maps to choose from: each once, none of Salmon Run, on a new install as on an old one", () => {
  for (const fill of [(r: Repo) => seedFromLocale(r, "fr-FR", LOCALE), old]) {
    const repo = base();
    fill(repo);
    assertEquals(stageList(repo, "a", new Localizer(repo.lexicon(), "fr-FR")).map((s) => [s.id, s.name]), [[vs(6), "Casse Rascasse"], [vs(13), "Institut Calam'arts"], [vs(15), "Supermarché Cétacé"]]);
  }
});

Deno.test("a map of Salmon Run chosen before becomes the map of the same name, or no map", () => {
  const repo = base();
  old(repo);
  const loc = new Localizer(repo.lexicon(), "fr-FR");
  assertEquals([versusTwin(loc, coop(102)), versusTwin(loc, coop(2)), versusTwin(loc, coop(-1)), versusTwin(loc, vs(6))], [vs(13), null, null, vs(6)]);
  savePrep(repo, "a", { maps: [`zones|${coop(102)}`, `zones|${vs(13)}`, `clams|${coop(-1)}`, `tower|${vs(6)}`] });
  const p = prepPayload(repo, "a", loc, { team: null, opponent: null })!;
  assertEquals([p.maps, p.stages.map((s) => s.stageName)], [[`zones|${vs(13)}`, `tower|${vs(6)}`], ["Casse Rascasse", "Institut Calam'arts", "Supermarché Cétacé"]]);
});

Deno.test("every map has its picture, played or not", async () => {
  const url = (h: string) => `https://assets.splatoon3.ink/splatnet/v3/stage_img/icon/high_resolution/${h}_0.png`;
  const nodes = [{ vsStageId: 13, id: vs(13), name: "Inkblot Art Academy", originalImage: { url: url("aa") } }, { id: coop(2), originalImage: { url: url("bb") } }, { id: vs(15), originalImage: null }];
  assertEquals([stagePictures({ data: { vsStages: { nodes } } }), stagePictures({ data: {} }), stagePictures(null)], [[{ id: vs(13), url: url("aa") }], [], []]);
  // An install that already has fresh rotations but no pictures yet asks again, once.
  const dir = await Deno.makeTempDir(), now = Date.now(), slot = { mode: "x", rule: "zones", start: "2099", end: "2100", stages: [], event: null, variant: null };
  await Deno.writeTextFile(`${dir}/schedules-v2-fr-FR.json`, JSON.stringify({ at: now, slots: [slot] }));
  let asked = 0;
  const got: unknown[] = [], json = (u: string) => Promise.resolve(u.endsWith("/schedules.json") ? (asked++, { data: { vsStages: { nodes } } }) : {});
  const s = new Schedules(dir, json, "fr-FR", (_l, _s, _loc, pics) => got.push(pics));
  await s.refresh(now + 1000);
  assertEquals([asked, got], [1, [[{ id: vs(13), url: url("aa") }]]]);
});

Deno.test("the picture of a map: SplatNet's own, else the one of the rotations; the studio takes the large one that is really here", async () => {
  const repo = base();
  repo.upsertImages([{ kind: "stageL", key: vs(13), img: "stage_img/l13.png" }, { kind: "stageL", key: vs(6), img: "stage_img/l6.png" }, { kind: "stage", key: vs(6), img: "stage_img/s6.png" }]);
  const loc = new Localizer(repo.lexicon(), "fr-FR");
  assertEquals([loc.img("stage", vs(13)), loc.img("stage", vs(6)), loc.img("stage", vs(15))], ["/img/stage_img/l13.png", "/img/stage_img/s6.png", null]);
  assertEquals([loc.stagePhoto(vs(6), () => true), loc.stagePhoto(vs(6), (k) => k.includes("s6")), loc.stagePhoto(vs(6), () => false)], ["/img/stage_img/l6.png", "/img/stage_img/s6.png", null]);
  // In the studio, what was chosen before is put right by itself.
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  old(app.repo);
  app.repo.setMeta(`studio:${app.accountId}`, JSON.stringify(patchShow(emptyShow(), { games: [{ rule: "zones", stageId: coop(102) }, { rule: "clams", stageId: coop(-1) }] })));
  assertEquals(app.studio.show(app.accountId!).games.slice(0, 2).map((g) => g.stageId), [vs(13), null]);
  app.close();
});
