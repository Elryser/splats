import { assertEquals } from "./_assert.ts";
import { Archive } from "../app/collect/archive.ts";

const sample = { detail: { id: "abc", name: "Joueur", nested: [1, 2, { é: "ü" }] } };
const KEY = "20261120T201500_0f8fad5b-d9cb-469f-a165-70867728950e";

Deno.test("archive round-trips JSON under a folder with spaces and accents", async () => {
  const root = await Deno.makeTempDir({ prefix: "Clément Dupont é " });
  const a = new Archive(`${root}/raw`);
  assertEquals(await a.has("acc", KEY), false);
  await a.write("acc", KEY, sample);
  assertEquals(await a.has("acc", KEY), true);
  assertEquals(await a.read("acc", KEY), sample);
  assertEquals(await a.read("acc", "20261120T201500_missing"), null);
});

Deno.test("leftover .tmp files are ignored", async () => {
  const root = await Deno.makeTempDir();
  const a = new Archive(root);
  await a.write("acc", KEY, sample);
  const dir = `${root}/acc/vs/2026-11`;
  await Deno.writeTextFile(`${dir}/20261120T210000_aaaa.json.gz.tmp`, "partial");
  const keys: string[] = [];
  for await (const k of a.keys("acc")) keys.push(k);
  assertEquals(keys, [KEY]);
  assertEquals(await a.has("acc", "20261120T210000_aaaa"), false);
});
