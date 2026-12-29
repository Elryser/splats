// The journal of what was read on a stream or in OBS (1.9.8): small, on one line each, in the support zip.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { Journal } from "../app/diag/journal.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { readZip } from "../app/diag/diagnostics.ts";

Deno.test("each line has its time and stays on one line, and the file never grows for ever", async () => {
  const dir = await Deno.makeTempDir(), j = new Journal(dir);
  j.note("obs", "match", { rule: "tower", at: 12 });
  j.add(["stream one\ntwo", "x".repeat(900)]);
  await j.flush();
  const lines = (await Deno.readTextFile(j.file)).trim().split("\n");
  assertEquals([lines.length, lines[0].slice(25), lines[1].slice(25), lines[2].length], [3, 'obs match {"rule":"tower","at":12}', "stream one two", 425]);
  for (let i = 0; i < 9; i++) j.add(Array(200).fill("y".repeat(300)));
  await j.flush();
  const { size } = await Deno.stat(j.file);
  assert(size > 60_000 && size < 260_000, `${size}`);
  assert((await Deno.readTextFile(j.file)).startsWith("20"), "cut between two lines");
});

Deno.test("what the page of the streams saw goes to the journal, and the journal to the support zip", async () => {
  const dataDir = await Deno.makeTempDir(), app = await createApp({ dataDir, demo: true, startTimers: false }), PORT = 47337;
  const call = (path: string, body?: unknown, readOnly = false) => handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method: body === undefined ? "GET" : "POST", headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT, { readOnly });
  assertEquals((await call("/api/watched/journal", { lines: ["match {\"rule\":\"zones\"}"] })).status, 200);
  for (const bad of [{}, { lines: "x" }, { lines: [1] }]) assertEquals((await call("/api/watched/journal", bad)).status, 400);
  assertEquals((await call("/api/watched/journal", { lines: ["x"] }, true)).status, 403);
  await app.journal.flush();
  const zip = readZip(new Uint8Array(await (await call("/api/diagnostics")).arrayBuffer()));
  assert(new TextDecoder().decode(zip["watch.log"]).includes('stream match {"rule":"zones"}'));
});
