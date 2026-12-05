import { assertEquals, assertStringIncludes } from "./_assert.ts";
import { APP_VERSION, DEFAULT_PORT, resolvePaths, SYNC_DEFAULT_MIN, SYNC_MAX, SYNC_MIN } from "../app/config.ts";

Deno.test("constants match the spec", () => {
  assertEquals(APP_VERSION, "0.8.2");
  assertEquals(DEFAULT_PORT, 47321);
  assertEquals([SYNC_MIN, SYNC_DEFAULT_MIN, SYNC_MAX], [3, 5, 15]);
});

Deno.test("resolvePaths uses --data dir with accents and spaces", () => {
  const p = resolvePaths("C:\\Users\\Clément Dupont\\AppData\\Local\\SPLATS");
  assertStringIncludes(p.db, "Clément Dupont");
  assertEquals(p.db.endsWith("splats.db"), true);
  assertEquals(p.raw.startsWith(p.data), true);
});
