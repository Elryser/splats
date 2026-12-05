import { assertEquals } from "./_assert.ts";
import { extractLexicon, imageHash } from "../app/lexicon/extract.ts";
import { Localizer, seedFromLocale } from "../app/lexicon/localize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import type { VsInfo } from "../app/collect/source.ts";

const sample = JSON.parse(await Deno.readTextFile(new URL("./fixtures/real_sample.json", import.meta.url))) as VsInfo;

Deno.test("extractLexicon finds the stage, 8 weapons with subs and specials", () => {
  const lex = extractLexicon(sample);
  const of = (k: string) => lex.names.filter((n) => n.kind === k);
  assertEquals(of("stage"), [{ kind: "stage", key: "VnNTdGFnZS0xNw==", name: "Humpback Pump Track" }]);
  assertEquals(new Set(of("weapon").map((n) => n.name)).size, 8);
  assertEquals(of("weapon").find((n) => n.key === "V2VhcG9uLTQ3")?.name, "Order Shot Replica");
  assertEquals(of("sub").length > 0 && of("special").length > 0, true);
  const stageImg = lex.images.find((i) => i.kind === "stage")!;
  assertEquals(stageImg.url.includes("stage_img/"), true);
  assertEquals(lex.images.some((i) => i.kind === "plate"), true);
  assertEquals(lex.images.some((i) => i.kind === "badge"), true);
});

Deno.test("power key is the image sha256", () => {
  const lex = extractLexicon(sample);
  const saver = lex.names.find((n) => n.kind === "power" && n.name === "Ink Saver (Main)")!;
  assertEquals(saver.key.startsWith("5c98cc37d2ce5629"), true);
  assertEquals(imageHash("https://x/resources/prod/v3/skill_img/" + "a".repeat(64) + "_0.png?Expires=1"), "a".repeat(64));
  assertEquals(imageHash("https://x/no-hash.png"), null);
});

Deno.test("localizer falls back to the other language then the raw name", () => {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertNames("en-US", [{ kind: "weapon", key: "W1", name: ".52 Gal" }, { kind: "weapon", key: "W2", name: "Splattershot" }]);
  repo.upsertNames("fr-FR", [{ kind: "weapon", key: "W1", name: "Calibre 2000" }]);
  repo.upsertImages([{ kind: "weapon", key: "W1", img: "weapon_illust/abc_0.png" }]);
  const fr = new Localizer(repo.lexicon(), "fr-FR");
  assertEquals(fr.name("weapon", "W1", "?"), "Calibre 2000");
  assertEquals(fr.name("weapon", "W2", "?"), "Splattershot");
  assertEquals(fr.name("weapon", "W3", "Raw"), "Raw");
  assertEquals(fr.name("weapon", null, "Raw"), "Raw");
  assertEquals(fr.img("weapon", "W1"), "/img/weapon_illust/abc_0.png");
  assertEquals(fr.img("weapon", "W2"), null);
});

Deno.test("seedFromLocale stores stage names by id", () => {
  const repo = new Repo(openDb(":memory:"));
  seedFromLocale(repo, "fr-FR", { stages: { "VnNTdGFnZS0xNw==": { name: "Piste Méroule" } }, weapons: {} });
  assertEquals(new Localizer(repo.lexicon(), "fr-FR").name("stage", "VnNTdGFnZS0xNw==", "x"), "Piste Méroule");
});
