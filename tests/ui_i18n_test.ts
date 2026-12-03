import { assertEquals } from "./_assert.ts";

const load = (l: string) => JSON.parse(Deno.readTextFileSync(new URL(`../app/ui/i18n/${l}.json`, import.meta.url)));
const keys = (o: Record<string, unknown>, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));

Deno.test("fr and en have the same keys", () => {
  const fr = keys(load("fr")).sort(), en = keys(load("en")).sort();
  assertEquals(fr.filter((k) => !en.includes(k)), []);
  assertEquals(en.filter((k) => !fr.includes(k)), []);
});

Deno.test("broken-connection banner text is present", () => {
  assertEquals(load("fr").status.brokenBanner.includes("50 matchs"), true);
  assertEquals(load("en").status.brokenBanner.includes("50 matches"), true);
});

Deno.test("every t() key used in the UI exists", () => {
  const fr = keys(load("fr"));
  const used = new Set<string>();
  for (const e of Deno.readDirSync(new URL("../app/ui/js/", import.meta.url))) {
    if (!e.isFile) continue;
    const src = Deno.readTextFileSync(new URL(`../app/ui/js/${e.name}`, import.meta.url));
    for (const m of src.matchAll(/\bt\("([\w.]+)"/g)) used.add(m[1]);
  }
  for (const e of Deno.readDirSync(new URL("../app/ui/js/views/", import.meta.url))) {
    const src = Deno.readTextFileSync(new URL(`../app/ui/js/views/${e.name}`, import.meta.url));
    for (const m of src.matchAll(/\bt\("([\w.]+)"/g)) used.add(m[1]);
  }
  assertEquals([...used].filter((k) => !fr.includes(k)), []);
});
