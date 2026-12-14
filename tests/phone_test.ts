import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { lanHandler, readPhone, savePhone } from "../app/server/phone.ts";

const PORT = 47321;

Deno.test("phone access needs the key, sets a cookie and is read-only", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const ph = savePhone(app.repo, { enabled: true });
  assertEquals([ph.enabled, ph.key.length], [true, 10]);
  const lan = lanHandler(app, PORT, () => readPhone(app.repo));
  const at = (path: string, init: RequestInit = {}) => lan(new Request(`http://192.168.1.20:47322${path}`, { ...init, headers: { host: "192.168.1.20:47322", ...(init.headers ?? {}) } }));
  assertEquals((await at("/api/status")).status, 401);
  assertEquals((await at(`/?k=wrong`)).status, 401);
  const first = await at(`/?k=${ph.key}`);
  assertEquals(first.status, 302);
  const cookie = first.headers.get("set-cookie")!;
  // 1.3.16: Lax, not Strict. The link opens from another app (the camera reading the QR code): Chrome did not send a
  // Strict cookie on the redirect that follows, so the page refused the phone it had just let in.
  assertEquals(cookie.includes("HttpOnly") && cookie.includes("SameSite=Lax"), true);
  const c = { cookie: cookie.split(";")[0] };
  assertEquals((await at("/api/status", { headers: c })).status, 200);
  assertEquals((await at("/api/overview", { headers: c })).status, 200);
  assertEquals((await at("/api/sync", { method: "POST", headers: { ...c, "x-splats": "1" } })).status, 403); // read-only
  assertEquals((await at("/api/backup", { headers: c })).status, 403); // no full data dump over wifi
  const st = await (await at("/api/status", { headers: c })).json();
  assertEquals(st.readOnly, true);
  // Switched off: the key no longer opens anything.
  savePhone(app.repo, { enabled: false });
  assertEquals((await at("/api/status", { headers: c })).status, 404);
  // The local app is unchanged.
  const local = await handle(new Request(`http://127.0.0.1:${PORT}/api/status`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT);
  assertEquals((await local.json()).readOnly, false);
  app.close();
});

Deno.test("a new key locks out the old one", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const a = savePhone(app.repo, { enabled: true });
  const b = savePhone(app.repo, { newKey: true });
  assertEquals(a.key !== b.key && b.enabled, true);
  app.close();
});
