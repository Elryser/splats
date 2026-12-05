import { assert_, assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { Updater } from "../app/update/updater.ts";
import { makeZip, packageFiles, sha256Hex } from "./_zip.ts";
import { APP_VERSION } from "../app/config.ts";
import type { Logger } from "../app/log.ts";

const PORT = 47321;
const H = { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1" };
const get = (path: string) => new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: H.host } });
const post = (path: string, body: unknown = {}) =>
  new Request(`http://127.0.0.1:${PORT}${path}`, { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(body) });
const REPO = "Elryser/splats-releases";
const log: Logger = { debug() {}, info() {}, warn() {}, error() {}, flush: () => Promise.resolve(), file: "" };
const NEXT = "99.0.0";

async function fakeUpdater() {
  const dir = await Deno.makeTempDir();
  await Deno.writeTextFile(join(dir, "SPLATS.exe"), "MZ");
  const zip = await makeZip(packageFiles(NEXT));
  const url = `https://github.com/${REPO}/releases/download/v${NEXT}/SPLATS-${NEXT}-win64.zip`;
  const rel = {
    tag_name: `v${NEXT}`, body: "notes", draft: false, prerelease: false, html_url: `https://github.com/${REPO}/releases/tag/v${NEXT}`,
    assets: [{ name: `SPLATS-${NEXT}-win64.zip`, size: zip.length, browser_download_url: url, digest: `sha256:${await sha256Hex(zip)}` }],
  };
  const f = (input: string | URL | Request) => {
    const u = String(input instanceof Request ? input.url : input);
    if (u.endsWith("/releases/latest")) return Promise.resolve(new Response(JSON.stringify(rel)));
    if (u === url) return Promise.resolve(new Response(new Blob([zip])));
    return Promise.resolve(new Response("", { status: 404 }));
  };
  return { dir, updater: new Updater({ installDir: dir, current: APP_VERSION, repo: REPO, fetch: f as typeof fetch, log, userAgent: "t" }) };
}

Deno.test("update API: check, install in the background, then restart through the launcher's exit code", async () => {
  const { dir, updater } = await fakeUpdater();
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, updater });
  let exits = 0;
  app.exitForUpdate = () => exits++;
  try {
    const s0 = await (await handle(get("/api/update"), app, PORT)).json();
    assertEquals([s0.state, s0.current, s0.auto, s0.updatedFrom], ["idle", APP_VERSION, true, null]);

    const r = await handle(post("/api/update/restart"), app, PORT);
    assertEquals(r.status, 409, "nothing staged yet");
    assertEquals(exits, 0);

    const c = await (await handle(post("/api/update/check"), app, PORT)).json();
    assertEquals([c.state, c.latest.version, c.latest.notes], ["available", NEXT, "notes"]);

    const i = await (await handle(post("/api/update/install"), app, PORT)).json();
    assert_(["downloading", "ready"].includes(i.state), i.state);
    for (let n = 0; n < 50 && app.updater.status().state !== "ready"; n++) await new Promise((ok) => setTimeout(ok, 20));
    assertEquals(app.updater.status().state, "ready");
    assertEquals(await Deno.readTextFile(join(dir, ".update", "ready")), NEXT);

    const ok = await (await handle(post("/api/update/restart"), app, PORT)).json();
    assertEquals(ok.restarting, true);
    await new Promise((done) => setTimeout(done, 400));
    assertEquals(exits, 1, "the engine exits once the answer is sent");
  } finally {
    app.close();
  }
});

Deno.test("update API: in demo or development there is nothing to update, and the setting can turn checks off", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  try {
    assertEquals((await (await handle(get("/api/update"), app, PORT)).json()).state, "unsupported");
    assertEquals((await (await handle(post("/api/update/check"), app, PORT)).json()).state, "unsupported");
    assertEquals(app.settings().updateCheck, true);
    await handle(post("/api/settings", { updateCheck: false }), app, PORT);
    assertEquals(app.settings().updateCheck, false);
    assertEquals((await (await handle(get("/api/update"), app, PORT)).json()).auto, false);
  } finally {
    app.close();
  }
});

Deno.test("update API: after an update, the app says which version it came from until the notice is seen", async () => {
  const data = await Deno.makeTempDir();
  const a = await createApp({ dataDir: data, demo: true, startTimers: false });
  a.repo.setMeta("lastRunVersion", "0.0.1");
  a.close();
  const b = await createApp({ dataDir: data, demo: true, startTimers: false });
  try {
    assertEquals((await (await handle(get("/api/update"), b, PORT)).json()).updatedFrom, "0.0.1");
    await handle(post("/api/update/seen"), b, PORT);
    assertEquals((await (await handle(get("/api/update"), b, PORT)).json()).updatedFrom, null);
    assertEquals(b.repo.getMeta("lastRunVersion"), APP_VERSION);
  } finally {
    b.close();
  }
  const c = await createApp({ dataDir: data, demo: true, startTimers: false });
  try {
    assertEquals((await (await handle(get("/api/update"), c, PORT)).json()).updatedFrom, null, "same version: no notice");
  } finally {
    c.close();
  }
});

Deno.test("update API: the phone cannot install or restart (read-only)", async () => {
  const { updater } = await fakeUpdater();
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, updater });
  try {
    const r = await handle(post("/api/update/install"), app, PORT, { readOnly: true });
    assertEquals(r.status, 403);
    assertEquals(app.updater.status().state, "idle");
  } finally {
    app.close();
  }
});
