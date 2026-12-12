import { assert_, assertEquals, assertStringIncludes } from "./_assert.ts";
import { APP_VERSION, DEFAULT_PORT, NXAPI_CLIENT_ID, resolvePaths, SYNC_DEFAULT_MIN, SYNC_MAX, SYNC_MIN } from "../app/config.ts";

Deno.test("constants match the spec", () => {
  assertEquals(APP_VERSION, "1.3.14");
  assertEquals(DEFAULT_PORT, 47321);
  assertEquals([SYNC_MIN, SYNC_DEFAULT_MIN, SYNC_MAX], [3, 5, 15]);
});

Deno.test("resolvePaths uses --data dir with accents and spaces", () => {
  const p = resolvePaths("C:\\Users\\Clément Dupont\\AppData\\Local\\SPLATS");
  assertStringIncludes(p.db, "Clément Dupont");
  assertEquals(p.db.endsWith("splats.db"), true);
  assertEquals(p.raw.startsWith(p.data), true);
});

Deno.test("SPLATS's own nxapi client id has the form s3si.ts accepts", () => {
  assert_(NXAPI_CLIENT_ID !== null && /^[A-Za-z0-9_-]+$/.test(NXAPI_CLIENT_ID), String(NXAPI_CLIENT_ID));
});
