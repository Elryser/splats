import { assertEquals } from "./_assert.ts";

// 1.3.28 gave the ink clock a "@keyframes ink-slosh" of its own: the later one won and the home mode buttons'
// wave stopped moving. Two animations never share a name.
Deno.test("every @keyframes name in the styles is used once", async () => {
  const names: string[] = [];
  for await (const f of Deno.readDir(new URL("../app/ui/css/", import.meta.url))) {
    if (!f.name.endsWith(".css")) continue;
    const css = await Deno.readTextFile(new URL(`../app/ui/css/${f.name}`, import.meta.url));
    for (const m of css.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)) names.push(m[1]);
  }
  assertEquals(names.filter((n, i) => names.indexOf(n) !== i), []);
});
