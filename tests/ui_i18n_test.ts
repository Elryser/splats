import { assertEquals } from "./_assert.ts";
import { tied } from "../app/ui/js/i18n.js";

const load = (l: string) => JSON.parse(Deno.readTextFileSync(new URL(`../app/ui/i18n/${l}.json`, import.meta.url)));
const keys = (o: Record<string, unknown>, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));

Deno.test("every dictionary has exactly the French keys, with the same {placeholders}", () => {
  const fr = load("fr");
  const frKeys = keys(fr).sort();
  const get = (o: Record<string, unknown>, k: string) =>
    k.split(".").reduce<unknown>((x, p) => (x as Record<string, unknown> | undefined)?.[p], o) as string;
  // The voice has several ways of saying a thing (" // "), which need not repeat every value.
  const vars = (s: string) => {
    const all = [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    return (String(s).includes(" // ") ? [...new Set(all)] : all).join(",");
  };
  for (const l of ["en", "es", "de", "it", "nl", "ru", "ja", "ko", "zh-CN", "zh-TW"]) {
    const d = load(l);
    const ks = keys(d).sort();
    assertEquals([l, frKeys.filter((k) => !ks.includes(k))], [l, []]);
    assertEquals([l, ks.filter((k) => !frKeys.includes(k))], [l, []]);
    assertEquals([l, frKeys.filter((k) => vars(get(fr, k)) !== vars(get(d, k)))], [l, []]);
  }
});

Deno.test("broken-connection banner text is present", () => {
  assertEquals(load("fr").health.fifty.includes("50 derniers matchs"), true);
  assertEquals(load("en").health.fifty.includes("50 matches"), true);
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

Deno.test("a line never begins with a colon in French, and a number keeps its sign everywhere", () => {
  assertEquals(tied("Le film : 50 % de « prises » ! Et toi ?", "fr-FR"), "Le film\u00a0: 50\u00a0% de «\u00a0prises\u00a0»\u00a0! Et toi\u00a0?");
  assertEquals(tied("Win rate : 50 %", "en-US"), "Win rate : 50\u00a0%");
});
