// Packaging self-check: proves the Nintendo adapter and its deno.land / jsr dependencies are in the bundled cache, and
// (1.9.3) that it follows a SplatNet whose query ids and version have changed. Offline: SplatNet is played by this file.
// Run: runtime\deno.exe run --cached-only -A app\selfcheck.ts
import { join } from "node:path";

const mod = await import("./collect/s3si_source.ts");
if (typeof mod.S3siSource !== "function" || typeof mod.startLogin !== "function") throw new Error("adapter incomplete");

const NEW: Record<string, string> = { LatestBattleHistoriesQuery: "1".repeat(64), VsHistoryDetailQuery: "2".repeat(64), WeaponQuery: "3".repeat(64) };
const VERSION = "99.0.0-0f1e2d3c", asked: string[] = [];
const script = Object.entries(NEW).map(([n, id]) => `{params:{id:"${id}",metadata:{},name:"${n}",operationKind:"query",text:null}};`).join("") +
  '"0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c";var r="revision_info_not_set",v=`99.0.0-`;';
const answer = (name: string) =>
  name === "LatestBattleHistoriesQuery"
    ? { latestBattleHistories: { historyGroups: { nodes: [{ historyDetails: { nodes: [{ id: "VnNIaXN0b3J5RGV0YWlsLXU" }] } }] } } }
    : { answered: name };
globalThis.fetch = async (input: Request | URL | string, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(input, init), url = new URL(req.url);
  if (!url.hostname.endsWith("av5ja.srv.nintendo.net")) throw new TypeError(`unexpected address in the self-check: ${url.hostname}`);
  if (url.pathname === "/") return new Response('<script defer src="/static/js/main.0a1b2c3d.js"></script>');
  if (url.pathname.endsWith(".js")) return new Response(script);
  const version = req.headers.get("x-web-view-ver");
  if (url.pathname === "/api/bullet_tokens") {
    asked.push(`sign-in ${version}`);
    return version === VERSION ? Response.json({ bulletToken: "bullet" }, { status: 201 }) : new Response("", { status: 403 });
  }
  const id = (await req.json()).extensions.persistedQuery.sha256Hash, name = Object.keys(NEW).find((n) => NEW[n] === id);
  asked.push(`${name ?? "old id"} ${version}`);
  return name && version === VERSION ? Response.json({ data: answer(name) }) : Response.json({ errors: [{ message: "Unknown query" }] }, { status: 400 });
};

const dir = await Deno.makeTempDir(), said: string[] = [];
const say = (m: string) => void said.push(m), log = { debug: say, info: say, warn: say, error: say, flush: () => Promise.resolve(), file: "" };
const stateFile = join(dir, "state.json");
await Deno.writeTextFile(stateFile, JSON.stringify({ loginState: { sessionToken: "s", gToken: "g", bulletToken: "b" }, nxapiConsent: true, userLang: "fr-FR", userCountry: "FR" }));
const source = new mod.S3siSource({ stateFile, vault: null, log, cacheDir: join(dir, "cache") });
const ids = await source.latestBattleIds();
if (ids.length !== 1) throw new Error(`the new list of matches was not read: ${JSON.stringify({ ids, asked, said })}`);
if (!said.some((m) => /LatestBattleHistoriesQuery now works with 11111111/.test(m))) throw new Error(`the repair was not told: ${JSON.stringify(said)}`);
await source.latestBattleIds();
if (asked.at(-1) !== `LatestBattleHistoriesQuery ${VERSION}` || asked.length !== 3) throw new Error(`asked again with the old id: ${asked.join(", ")}`);

// The last step of the sign-in, refused as too old, is sent again with today's version.
const again = new mod.S3siSource({ stateFile, vault: null, log, cacheDir: join(dir, "cache2") });
asked.length = 0;
const token = await again.bulletToken({ webServiceToken: "g", userLang: "fr-FR", userCountry: "FR" });
if (token !== "bullet" || asked.join() !== `sign-in 10.0.0-d15503c4,sign-in ${VERSION}`) throw new Error(`sign-in: ${token}, ${asked.join()}`);
await Deno.remove(dir, { recursive: true });
console.log("selfcheck ok: the adapter is whole, and follows a SplatNet that has changed");
