import { assertEquals } from "./_assert.ts";

const UI = new URL("../app/ui/js/", import.meta.url);
/** Every module of the pages, whatever its folder. */
function* modules(dir = UI): Generator<URL> {
  for (const e of Deno.readDirSync(dir)) {
    if (e.isDirectory) yield* modules(new URL(`${e.name}/`, dir));
    else if (e.name.endsWith(".js")) yield new URL(e.name, dir);
  }
}
/** The names of `const a = f(x, y), b = [1, 2];`, whatever stands between the commas. @param at just after `const ` */
function declared(src: string, at: number): string[] {
  const names: string[] = [];
  let depth = 0, wait = true;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (wait) {
      const m = /^\s*([\w$]+)/.exec(src.slice(i, i + 80));
      if (m) names.push(m[1]), i += m[0].length - 1;
      wait = false;
    } else if (c === '"' || c === "'" || c === "`") {
      while (src[++i] !== c && i < src.length) if (src[i] === "\\") i++;
    } else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (depth === 0 && c === ",") wait = true;
    else if (depth === 0 && c === ";") break;
  }
  return names;
}
/** The names a module gives; null when it passes on everything of another one. */
function given(src: string): Set<string> | null {
  if (/^export \* from/m.test(src)) return null;
  const names = [...src.matchAll(/^export (?:async )?(?:function\*?|class) ([\w$]+)/gm)].map((m) => m[1]);
  for (const m of src.matchAll(/^export (?:const|let|var) (?![{[])/gm)) names.push(...declared(src, m.index + m[0].length));
  for (const m of src.matchAll(/^export (?:const|let) [{[]([^}\]]+)[}\]]/gm)) names.push(...m[1].split(",").map((x) => x.split(":").at(-1)!.split("=")[0].trim()));
  for (const m of src.matchAll(/^export \{([^}]+)\}/gm)) names.push(...m[1].split(",").map((x) => x.trim().split(" as ").at(-1)!.trim()));
  if (/^export default/m.test(src)) names.push("default");
  return new Set(names.filter(Boolean));
}

// The browser refuses a whole page for one name that is not there any more; nothing else says it before the page is opened.
Deno.test("every name a page takes from another module is given by it", async () => {
  const seen = new Map<string, Set<string> | null>(), wrong: string[] = [];
  let n = 0;
  for (const url of modules()) {
    const src = await Deno.readTextFile(url);
    for (const m of src.matchAll(/^(?:import|export) \{([^}]+)\} from "(\.[^"]+)"/gm)) {
      const to = new URL(m[2], url), key = to.pathname;
      if (!seen.has(key)) seen.set(key, await Deno.readTextFile(to).then(given, () => new Set<string>()));
      const has = seen.get(key);
      for (const name of m[1].split(",").map((x) => x.trim().split(" as ")[0].trim()).filter(Boolean)) {
        n++;
        if (has && !has.has(name)) wrong.push(`${url.pathname.split("/js/")[1]}: ${name} of ${m[2]}`);
      }
    }
  }
  assertEquals(wrong, []);
  assertEquals(n > 500, true);
});
