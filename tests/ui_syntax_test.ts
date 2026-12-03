import { assertEquals } from "./_assert.ts";

// Every browser module must at least parse and resolve its imports (no bundler would catch it otherwise).
Deno.test("all UI modules parse", async () => {
  const dir = new URL("../app/ui/js/", import.meta.url);
  const files = [
    ...[...Deno.readDirSync(dir)].filter((e) => e.isFile && e.name.endsWith(".js")).map((e) => new URL(e.name, dir).pathname),
    ...[...Deno.readDirSync(new URL("views/", dir))].filter((e) => e.name.endsWith(".js")).map((e) => new URL(`views/${e.name}`, dir).pathname),
  ];
  const out = await new Deno.Command(Deno.execPath(), { args: ["check", "--quiet", ...files], stdout: "piped", stderr: "piped" }).output();
  const err = new TextDecoder().decode(out.stderr);
  assertEquals(out.code === 0 ? "" : err.slice(0, 800), "");
});
