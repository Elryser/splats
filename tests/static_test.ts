import { assertEquals } from "./_assert.ts";
import { APP_VERSION } from "../app/config.ts";
import { handle } from "../app/server/server.ts";
import type { App } from "../app/app.ts";

// The pages and their files: after an update, never one of the version before (1.7.1).
const PORT = 47321;
const get = (path: string, headers: Record<string, string> = {}) => handle(new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}`, ...headers } }), {} as App, PORT);

Deno.test("the scripts and styles of a page carry its version in their address", async () => {
  for (const page of ["/", "/onair.html", "/overlay.html"]) {
    const res = await get(page), html = await res.text(), files = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]);
    assertEquals([res.headers.get("cache-control"), files.length > 2, files.every((f) => f.startsWith(`v/${APP_VERSION}/`))], ["no-store", true, true]);
    for (const f of files) {
      const r = await get(`/${f}`);
      assertEquals([f, r.status, await r.text()], [f, 200, await Deno.readTextFile(new URL(`../app/ui/${f.replace(/^v\/[^/]+\//, "")}`, import.meta.url))]);
    }
  }
});

Deno.test("a file is asked again each time, and not sent again when it is the same", async () => {
  const res = await get("/i18n/fr.json"), etag = res.headers.get("etag")!;
  await res.body?.cancel();
  assertEquals([res.headers.get("cache-control"), etag.includes(APP_VERSION)], ["no-cache", true]);
  const again = await get("/i18n/fr.json", { "if-none-match": etag });
  assertEquals([again.status, await again.text()], [304, ""]);
  const old = await get("/i18n/fr.json", { "if-none-match": '"1.0.0-x"' });
  assertEquals([old.status, (await old.text()).length > 100], [200, true]);
});

Deno.test("the version in the address opens nothing else", async () => {
  for (const p of ["/v/1.0/../../config.ts", "/v/1.0/%2e%2e/%2e%2e/config.ts", "/v/", "/v/1.7.1/", "/v/1.7.1/v/1.7.1/js/app.js"]) {
    const r = await get(p);
    await r.body?.cancel();
    assertEquals([p, r.status], [p, 404]);
  }
});
