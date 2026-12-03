import { assertEquals } from "./_assert.ts";
import { checkRequest } from "../app/server/security.ts";

const P = 47321;
const req = (method: string, headers: Record<string, string>) =>
  new Request(`http://127.0.0.1:${P}/api/sync`, { method, headers });

Deno.test("foreign Host is rejected", () => {
  assertEquals(checkRequest(req("GET", { host: `evil.example:${P}` }), P)?.status, 403);
});
Deno.test("cross-site POST is rejected", () => {
  assertEquals(checkRequest(req("POST", { host: `127.0.0.1:${P}`, origin: "https://evil.example", "x-splats": "1" }), P)?.status, 403);
});
Deno.test("POST without X-SPLATS is rejected", () => {
  assertEquals(checkRequest(req("POST", { host: `127.0.0.1:${P}`, origin: `http://127.0.0.1:${P}` }), P)?.status, 403);
});
Deno.test("same-origin POST and plain GET pass", () => {
  assertEquals(checkRequest(req("POST", { host: `localhost:${P}`, origin: `http://localhost:${P}`, "x-splats": "1" }), P), null);
  assertEquals(checkRequest(req("GET", { host: `127.0.0.1:${P}` }), P), null);
});
