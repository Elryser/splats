// 1.9.3: when Nintendo updates SplatNet, the ids of its queries and the version to announce change. SPLATS reads the new
// ones from SplatNet itself, tries again, and remembers what worked.
import { assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { extractAllQueryHashes } from "../app/collect/query_hash.ts";
import { outdated, WebApp } from "../app/collect/web_app.ts";

const id = (c: string) => c.repeat(64), OLD = id("a"), NEW = id("b"), OTHER = id("c");
const page = (hashes: Record<string, string>, version = "11.0.0") =>
  Object.entries(hashes).map(([n, h]) => `{params:{id:"${h}",metadata:{},name:"${n}",operationKind:"query",text:null}};`).join("") +
  `"0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c";var r="revision_info_not_set",v=\`${version}-\`;`;
const http = (status: number, message = "Splatnet3 request failed") => Object.assign(new Error(message), { response: { status } });

type Site = { js: string; reads: number; down?: boolean };
const app = async (site: Site, o: { dir?: string; now?: () => number; builtIn?: string } = {}) => {
  const said: string[] = [], dir = o.dir ?? await Deno.makeTempDir();
  const web = new WebApp({
    cacheDir: dir, builtIn: o.builtIn ?? "10.0.0-d15503c4", names: { LatestQuery: OLD, DetailQuery: OTHER }, now: o.now ?? (() => 1_000_000),
    log: { info: (m) => said.push(m), warn: (m) => said.push(m) },
    fetchText: (u) => {
      if (site.down) return Promise.reject(new TypeError("offline"));
      if (u.endsWith("/")) return site.reads++, Promise.resolve(`<script src="/static/js/main.1234.js"></script>`);
      return Promise.resolve(site.js);
    },
  });
  return { web, said, dir };
};
/** A SplatNet that knows some ids, and from some version on. */
const splatnet = (known: string[], version: string | null = null) => {
  const asked: [string, string | null][] = [];
  return { asked, send: (q: string, v: string | null) => {
    asked.push([q, v]);
    if (version && v !== version) return Promise.reject(http(403, "Forbidden error (ERROR_OBSOLETE_VERSION)"));
    return known.includes(q) ? Promise.resolve("ok") : Promise.reject(http(400, 'Splatnet3 request failed: {"errors":[{"message":"Unknown query"}]}'));
  } };
};

Deno.test("nothing changed: one request, and SplatNet's page is not read", async () => {
  const site: Site = { js: page({ LatestQuery: NEW }), reads: 0 }, { web } = await app(site), s = splatnet([OLD]);
  assertEquals([await web.ask(OLD, s.send), s.asked, site.reads], ["ok", [[OLD, null]], 0]);
});

Deno.test("a new id: read from SplatNet, used at once, then first, also after a restart", async () => {
  const site: Site = { js: page({ LatestQuery: NEW, DetailQuery: OTHER }), reads: 0 }, { web, said, dir } = await app(site), s = splatnet([NEW]);
  assertEquals([await web.ask(OLD, s.send), site.reads], ["ok", 1]);
  assertEquals(s.asked, [[OLD, null], [NEW, "11.0.0-0f1e2d3c"]]);
  assertEquals(said, ["SplatNet changed: LatestQuery now works with bbbbbbbb, web app 11.0.0-0f1e2d3c"]);
  s.asked.length = 0;
  await web.ask(OLD, s.send);
  assertEquals([s.asked, site.reads], [[[NEW, "11.0.0-0f1e2d3c"]], 1]);
  const next = await app(site, { dir });
  s.asked.length = 0;
  await next.web.ask(OLD, s.send);
  assertEquals([s.asked, site.reads], [[[NEW, "11.0.0-0f1e2d3c"]], 1]);
  // A new SPLATS comes with new ids: what was learnt for the old ones is forgotten.
  const later = await app(site, { dir, builtIn: "11.0.0-0f1e2d3c" });
  s.asked.length = 0;
  await later.web.ask(NEW, s.send);
  assertEquals(s.asked, [[NEW, null]]);
});

Deno.test("only the version is too old: the same id again, with today's", async () => {
  const site: Site = { js: page({ LatestQuery: OLD }), reads: 0 }, { web } = await app(site), s = splatnet([OLD], "11.0.0-0f1e2d3c");
  assertEquals([await web.ask(OLD, s.send), s.asked], ["ok", [[OLD, null], [OLD, "11.0.0-0f1e2d3c"]]]);
  assertEquals(web.version, "11.0.0-0f1e2d3c", "the sign-in announces it too");
});

Deno.test("when it cannot be repaired, the first error is told, and SplatNet's page is read once an hour at most", async () => {
  let now = 1_000_000;
  const site: Site = { js: page({ LatestQuery: OLD }, "10.0.0"), reads: 0 }, { web } = await app(site, { now: () => now }), s = splatnet([]);
  const fail = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e as { response?: { status: number } }).response?.status ?? (e as Error).message);
  assertEquals([await fail(web.ask(OLD, s.send)), await fail(web.ask(OLD, s.send)), await fail(web.ask(OTHER, s.send)), site.reads], [400, 400, 400, 1]);
  const n = s.asked.length;
  await fail(web.ask(OLD, s.send));
  assertEquals(s.asked.length - n, 1, "no second round of tries for a query already given up: one match that fails does not make four requests");
  now += 3600_001;
  assertEquals([await fail(web.ask(OLD, s.send)), site.reads], [400, 2]);
  site.down = true, now += 3600_001;
  assertEquals(await fail(web.ask(OLD, s.send)), 400, "SplatNet's page out of reach: the same error");
});

Deno.test("what a later update breaks again is repaired again", async () => {
  let now = 1_000_000;
  const site: Site = { js: page({ LatestQuery: NEW }), reads: 0 }, { web } = await app(site, { now: () => now });
  assertEquals(await web.ask(OLD, splatnet([NEW]).send), "ok");
  now += 40 * 86_400_000, site.js = page({ LatestQuery: id("d") }, "12.0.0");
  const s = splatnet([id("d")]);
  assertEquals([await web.ask(OLD, s.send), s.asked.at(-1), site.reads], ["ok", [id("d"), "12.0.0-0f1e2d3c"], 2]);
});

Deno.test("a sign-in to renew, a connection that is down, a server that is busy: not a reason to look for new ids", async () => {
  assertEquals([http(400), http(404), http(403, "ERROR_OBSOLETE_VERSION"), http(401), http(500), http(503), http(429), new TypeError("offline"), new Error("x")].map(outdated),
    [true, true, true, false, false, false, false, false, false]);
  const site: Site = { js: page({}), reads: 0 }, { web } = await app(site);
  await web.ask(OLD, () => Promise.reject(http(503))).catch(() => {});
  assertEquals(site.reads, 0);
});

Deno.test("ids of the queries that come by pages are read too", () => {
  const js = `{params:{id:"${OLD}",metadata:{connection:[{count:"first",cursor:"cursor",direction:"forward",path:["x","y"]}]},name:"PagedQuery",operationKind:"query"}},` +
    `{params:{id:"${NEW}",metadata:{},name:"PlainQuery"}}`;
  assertEquals(extractAllQueryHashes(js), { PagedQuery: OLD, PlainQuery: NEW });
});

Deno.test("the page read serves every query of SPLATS (query-hashes.json)", async () => {
  const site: Site = { js: page({ LatestQuery: NEW, WeaponQuery: OTHER }), reads: 0 }, { web, dir } = await app(site);
  await web.ask(OLD, splatnet([NEW]).send);
  const c = JSON.parse(await Deno.readTextFile(join(dir, "query-hashes.json")));
  assertEquals([c.hashes.WeaponQuery, c.webViewVersion], [OTHER, "11.0.0-0f1e2d3c"]);
});
