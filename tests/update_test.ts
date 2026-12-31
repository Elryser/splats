import { assert_, assertEquals, assertRejects } from "./_assert.ts";
import { join } from "node:path";
import { makeZip, packageFiles, sha256Hex } from "./_zip.ts";
import { compareVersions, parseVersion } from "../app/update/version.ts";
import { parseRelease } from "../app/update/release.ts";
import { extractZip, ZipError } from "../app/update/zip.ts";
import { schemaOf, Updater } from "../app/update/updater.ts";
import { nxapiClientFor } from "../app/collect/nxapi_client.ts";
import type { Logger } from "../app/log.ts";

const REPO = "Elryser/splats-releases";
const DL = `https://github.com/${REPO}/releases/download`;
const log: Logger = { debug() {}, info() {}, warn() {}, error() {}, flush: () => Promise.resolve(), file: "" };
const exists = async (p: string) => !!(await Deno.stat(p).catch(() => null));

Deno.test("versions compare by number, with or without v, a pre-release before its release", () => {
  assert_(compareVersions("0.9.0", "0.8.2") > 0);
  assert_(compareVersions("v0.10.0", "0.9.9") > 0);
  assertEquals(compareVersions("v0.9.0", "0.9.0"), 0);
  assertEquals(compareVersions("0.9", "0.9.0"), 0);
  assert_(compareVersions("0.9.0-rc1", "0.9.0") < 0);
  assert_(compareVersions("1.0.0", "0.99.99") > 0);
  assertEquals(parseVersion("banana"), null);
  assertEquals(parseVersion("v1.2.3")?.parts, [1, 2, 3]);
});

function release(v: string, extra: Record<string, unknown> = {}, asset: Record<string, unknown> = {}) {
  return {
    tag_name: `v${v}`,
    name: `SPLATS ${v}`,
    body: `NOUVEAU DANS LA ${v}\n- truc`,
    draft: false,
    prerelease: false,
    published_at: "2026-12-06T10:00:00Z",
    html_url: `https://github.com/${REPO}/releases/tag/v${v}`,
    assets: [{
      name: `SPLATS-${v}-win64.zip`,
      size: 1234,
      browser_download_url: `${DL}/v${v}/SPLATS-${v}-win64.zip`,
      digest: "sha256:" + "ab".repeat(32),
      ...asset,
    }],
    ...extra,
  };
}

Deno.test("a release gives its version, notes, zip and GitHub's SHA-256", () => {
  const r = parseRelease(release("0.9.1"), REPO)!;
  assertEquals(r.version, "0.9.1");
  assertEquals(r.notes, "NOUVEAU DANS LA 0.9.1\n- truc");
  assertEquals(r.zip, { name: "SPLATS-0.9.1-win64.zip", size: 1234, url: `${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`, sha256: "ab".repeat(32), hashUrl: null });
  assertEquals(r.page, `https://github.com/${REPO}/releases/tag/v0.9.1`);
});

Deno.test("without GitHub's digest, the .sha256 file next to the zip is used", () => {
  const rel = release("0.9.1", {}, { digest: null });
  rel.assets.push({ name: "SPLATS-0.9.1-win64.zip.sha256", size: 90, browser_download_url: `${DL}/v0.9.1/SPLATS-0.9.1-win64.zip.sha256` } as never);
  const r = parseRelease(rel, REPO)!;
  assertEquals(r.zip.sha256, null);
  assertEquals(r.zip.hashUrl, `${DL}/v0.9.1/SPLATS-0.9.1-win64.zip.sha256`);
});

Deno.test("drafts, pre-releases, other versions, other repositories and unhashed zips are refused", () => {
  assertEquals(parseRelease(release("0.9.1", { draft: true }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", { prerelease: true }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", {}, { name: "SPLATS-0.9.0-win64.zip" }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", {}, { browser_download_url: "https://evil.example/SPLATS-0.9.1-win64.zip" }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", {}, { browser_download_url: `https://github.com/someone/else/releases/download/v0.9.1/SPLATS-0.9.1-win64.zip` }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", {}, { digest: null }), REPO), null);
  assertEquals(parseRelease(release("0.9.1", { tag_name: "nightly" }), REPO), null);
  assertEquals(parseRelease({ message: "Not Found" }, REPO), null);
});

Deno.test("a zip from Compress-Archive is extracted without its SPLATS folder, stored and deflated", async () => {
  const dir = await Deno.makeTempDir();
  const n = await extractZip(await makeZip(packageFiles("0.9.1")), dir);
  assertEquals(n, 5);
  assertEquals(await Deno.readTextFile(join(dir, "SPLATS.exe")), "MZ launcher");
  assertEquals(await Deno.readTextFile(join(dir, "app", "config.ts")), 'export const APP_VERSION = "0.9.1";\n');
  assertEquals(await Deno.readTextFile(join(dir, "runtime", "deno.exe")), "MZ deno".repeat(200));
  assertEquals(await Deno.readTextFile(join(dir, "LISEZMOI.txt")), "é à ü ✓");
});

Deno.test("a zip made by another tool, with backslashes and folder entries, is extracted the same way", async () => {
  const dir = await Deno.makeTempDir();
  const bytes = await Deno.readFile(new URL("./fixtures/update/package-9.9.9.zip", import.meta.url));
  assertEquals(await extractZip(bytes, dir), 5);
  assertEquals(await Deno.readTextFile(join(dir, "app", "config.ts")), 'export const APP_VERSION = "9.9.9";\n');
  assertEquals(await Deno.readTextFile(join(dir, "deno_dir", "remote", "https", "deno.land", "x.json")), '{"é": 1}');
  assertEquals((await Deno.readFile(join(dir, "runtime", "deno.exe"))).length, 8 * 5000);
});

Deno.test("a zip whose files sit at the top level is extracted as is", async () => {
  const dir = await Deno.makeTempDir();
  await extractZip(await makeZip(packageFiles("0.9.1", "")), dir);
  assert_(await exists(join(dir, "SPLATS.exe")));
});

Deno.test("a zip that writes outside its folder, or is not a zip, is refused before anything is written", async () => {
  for (const evil of ["SPLATS/../../evil.txt", "/etc/evil", "C:/evil.txt", "SPLATS/app/../../../evil"]) {
    const dir = await Deno.makeTempDir();
    const bytes = await makeZip([...packageFiles("0.9.1"), { name: evil, data: "x" }]);
    await assertRejects(() => extractZip(bytes, dir), ZipError);
    assertEquals([...Deno.readDirSync(dir)].length, 0, evil);
  }
  const dir = await Deno.makeTempDir();
  await assertRejects(() => extractZip(new TextEncoder().encode("not a zip at all, just text"), dir), ZipError);
  const truncated = (await makeZip(packageFiles("0.9.1"))).slice(0, 60);
  await assertRejects(() => extractZip(truncated, dir), ZipError);
});

/** A fake GitHub: the API answer for the latest release, and the bytes of each download URL. */
function fakeGitHub(latest: unknown, files: Record<string, Uint8Array<ArrayBuffer> | string> = {}, opts: { status?: number; headers?: Record<string, string> } = {}) {
  const calls: string[] = [];
  const f = (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url === `https://api.github.com/repos/${REPO}/releases/latest`) {
      return Promise.resolve(new Response(JSON.stringify(latest), { status: opts.status ?? 200, headers: opts.headers }));
    }
    const body = files[url];
    if (body === undefined) return Promise.resolve(new Response("nope", { status: 404 }));
    return Promise.resolve(new Response(typeof body === "string" ? body : new Blob([body]), { status: 200 }));
  };
  return { fetch: f as typeof fetch, calls };
}

async function installDir(): Promise<string> {
  const d = await Deno.makeTempDir({ prefix: "SPLATS install é " });
  await Deno.writeTextFile(join(d, "SPLATS.exe"), "MZ old");
  await Deno.mkdir(join(d, "runtime"));
  await Deno.writeTextFile(join(d, "runtime", "deno.exe"), "MZ old deno");
  return d;
}

function updater(dir: string | null, gh: { fetch: typeof fetch }, current = "0.9.0") {
  return new Updater({ installDir: dir, current, repo: REPO, fetch: gh.fetch, log, userAgent: "SPLATS-test" });
}

Deno.test("without a packaged install (development, demo), the updater does nothing", async () => {
  const gh = fakeGitHub(release("0.9.1"));
  const u = updater(null, gh);
  await u.init();
  assertEquals((await u.check()).state, "unsupported");
  assertEquals(gh.calls.length, 0);
});

Deno.test("checking finds a newer release, or says it is up to date", async () => {
  const dir = await installDir();
  const u = updater(dir, fakeGitHub(release("0.9.1")));
  await u.init();
  const s = await u.check();
  assertEquals(s.state, "available");
  assertEquals(s.latest?.version, "0.9.1");
  assertEquals(s.latest?.notes, "NOUVEAU DANS LA 0.9.1\n- truc");
  assert_(s.checkedAt);
  assertEquals((await updater(dir, fakeGitHub(release("0.9.0"))).check()).state, "uptodate");
  assertEquals((await updater(dir, fakeGitHub(release("0.8.2"))).check()).state, "uptodate");
});

Deno.test("checking reports GitHub's rate limit, a missing release and a network failure as codes", async () => {
  const dir = await installDir();
  const limited = fakeGitHub({ message: "API rate limit exceeded" }, {}, { status: 403, headers: { "x-ratelimit-remaining": "0" } });
  assertEquals((await updater(dir, limited).check()).error, "rate_limited");
  assertEquals((await updater(dir, fakeGitHub({ message: "Not Found" }, {}, { status: 404 })).check()).error, "no_release");
  const down = new Updater({ installDir: dir, current: "0.9.0", repo: REPO, fetch: (() => Promise.reject(new TypeError("dns"))) as typeof fetch, log, userAgent: "t" });
  const s = await down.check();
  assertEquals([s.state, s.error], ["error", "network"]);
});

Deno.test("installing downloads the zip, checks its SHA-256 and stages it with a ready marker", async () => {
  const dir = await installDir();
  const zip = await makeZip(packageFiles("0.9.1"));
  const rel = release("0.9.1", {}, { digest: "sha256:" + (await sha256Hex(zip)), size: zip.length });
  const gh = fakeGitHub(rel, { [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`]: zip });
  const u = updater(dir, gh);
  await u.check();
  const s = await u.install();
  assertEquals([s.state, s.error, s.progress], ["ready", null, 1]);
  assertEquals(await Deno.readTextFile(join(dir, ".update", "ready")), "0.9.1");
  assertEquals(await Deno.readTextFile(join(dir, ".update", "SPLATS", "app", "config.ts")), 'export const APP_VERSION = "0.9.1";\n');
  assert_(!(await exists(join(dir, ".update", "SPLATS.partial"))));
  assertEquals(await Deno.readTextFile(join(dir, "SPLATS.exe")), "MZ old", "the running install is left alone");
  assert_(u.canRestart());
});

Deno.test("the hash can come from the .sha256 file published next to the zip", async () => {
  const dir = await installDir();
  const zip = await makeZip(packageFiles("0.9.1"));
  const rel = release("0.9.1", {}, { digest: null, size: zip.length });
  rel.assets.push({ name: "SPLATS-0.9.1-win64.zip.sha256", browser_download_url: `${DL}/v0.9.1/SPLATS-0.9.1-win64.zip.sha256` } as never);
  const gh = fakeGitHub(rel, {
    [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`]: zip,
    [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip.sha256`]: `${(await sha256Hex(zip)).toUpperCase()}  SPLATS-0.9.1-win64.zip\r\n`,
  });
  const u = updater(dir, gh);
  await u.check();
  assertEquals((await u.install()).state, "ready");
});

Deno.test("a download that does not match the hash, or a package of the wrong version, is never staged", async () => {
  const dir = await installDir();
  const zip = await makeZip(packageFiles("0.9.1"));
  const bad = updater(dir, fakeGitHub(release("0.9.1", {}, { size: zip.length }), { [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`]: zip }));
  await bad.check();
  const s = await bad.install();
  assertEquals([s.state, s.error], ["error", "bad_hash"]);
  assert_(!(await exists(join(dir, ".update", "ready"))));
  assert_(!(await exists(join(dir, ".update", "SPLATS"))));

  const lying = await makeZip(packageFiles("0.8.0")); // published as 0.9.1 but contains 0.8.0
  const u = updater(dir, fakeGitHub(release("0.9.1", {}, { digest: "sha256:" + (await sha256Hex(lying)), size: lying.length }), { [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`]: lying }));
  await u.check();
  assertEquals((await u.install()).error, "bad_package");
  assert_(!(await exists(join(dir, ".update", "ready"))));
  assert_(!(await exists(join(dir, ".update", "SPLATS"))));
  assert_(!(await exists(join(dir, ".update", "SPLATS.partial"))));

  const noExe = await makeZip(packageFiles("0.9.1").filter((f) => !f.name.endsWith("SPLATS.exe")));
  const v = updater(dir, fakeGitHub(release("0.9.1", {}, { digest: "sha256:" + (await sha256Hex(noExe)), size: noExe.length }), { [`${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`]: noExe }));
  await v.check();
  assertEquals((await v.install()).error, "bad_package");
});

Deno.test("after a failed download, installing again retries the same release", async () => {
  const dir = await installDir();
  const zip = await makeZip(packageFiles("0.9.1"));
  const url = `${DL}/v0.9.1/SPLATS-0.9.1-win64.zip`;
  const files: Record<string, Uint8Array<ArrayBuffer> | string> = {};
  const gh = fakeGitHub(release("0.9.1", {}, { digest: "sha256:" + (await sha256Hex(zip)), size: zip.length }), files);
  const u = updater(dir, gh);
  await u.check();
  assertEquals(u.status().installable, true);
  const first = await u.install(); // the zip is not there: HTTP 404
  assertEquals([first.state, first.error, first.installable], ["error", "download", true]);
  files[url] = zip;
  assertEquals((await u.install()).state, "ready");
  assertEquals(u.status().installable, false);
});

Deno.test("install does nothing when no newer release is known", async () => {
  const dir = await installDir();
  const u = updater(dir, fakeGitHub(release("0.9.0")));
  await u.check();
  assertEquals((await u.install()).state, "uptodate");
  assert_(!(await exists(join(dir, ".update"))));
});

Deno.test("at start: an update staged earlier is ready, half-done ones and old files are cleaned, a failed apply is reported", async () => {
  const dir = await installDir();
  // A complete staged update from a session that quit before restarting.
  await Deno.mkdir(join(dir, ".update", "SPLATS", "app"), { recursive: true });
  await Deno.writeTextFile(join(dir, ".update", "SPLATS", "app", "config.ts"), 'export const APP_VERSION = "0.9.1";');
  await Deno.writeTextFile(join(dir, ".update", "ready"), "0.9.1");
  await Deno.mkdir(join(dir, ".update", "old", "app"), { recursive: true });
  await Deno.mkdir(join(dir, ".update", "old-123"), { recursive: true });
  await Deno.mkdir(join(dir, ".update", "SPLATS.partial"), { recursive: true });
  const u = updater(dir, fakeGitHub(release("0.9.1")));
  await u.init();
  assertEquals(u.status().state, "ready");
  assertEquals(u.status().latest?.version, "0.9.1");
  assert_(!(await exists(join(dir, ".update", "old"))));
  assert_(!(await exists(join(dir, ".update", "old-123"))));
  assert_(!(await exists(join(dir, ".update", "SPLATS.partial"))));
  assert_(await exists(join(dir, ".update", "SPLATS")));

  // A staged update that is not newer than what runs now (the launcher already applied it): removed.
  const now = updater(dir, fakeGitHub(release("0.9.1")), "0.9.1");
  await now.init();
  assertEquals(now.status().state, "idle");
  assert_(!(await exists(join(dir, ".update", "SPLATS"))));
  assert_(!(await exists(join(dir, ".update", "ready"))));

  // The launcher could not swap the files: it renamed "ready" to "failed".
  await Deno.mkdir(join(dir, ".update", "SPLATS"), { recursive: true });
  await Deno.writeTextFile(join(dir, ".update", "failed"), "0.9.2");
  const f = updater(dir, fakeGitHub(release("0.9.2")));
  await f.init();
  assertEquals([f.status().state, f.status().error], ["error", "apply_failed"]);
  assert_(!(await exists(join(dir, ".update", "SPLATS"))));
  assert_(!(await exists(join(dir, ".update", "failed"))));
});

Deno.test("SPLATS's own nxapi client id replaces the stored one only when it is set", () => {
  assertEquals(nxapiClientFor("erdX8zpYJYNSP02ZJisdQQ", null), "erdX8zpYJYNSP02ZJisdQQ");
  assertEquals(nxapiClientFor(undefined, null), undefined);
  assertEquals(nxapiClientFor("erdX8zpYJYNSP02ZJisdQQ", "MyOwnId_123"), "MyOwnId_123");
});

// 1.9.9: back to the version before.
Deno.test("going back: the version this PC had, else the latest older one; never past a database it cannot read", async () => {
  const older = ["1.9.2", "1.9.5", "1.9.7", "1.9.8", "2.0.0"], db = (n: number) => `export const MIGRATIONS: string[] = [\n${"  // a `word` in a comment\n  `CREATE`,\n".repeat(n)}\n];\n`;
  const zips: Record<string, Uint8Array<ArrayBuffer>> = {}, list: unknown[] = [];
  for (const v of older) {
    const zip = await makeZip([...packageFiles(v), { name: "SPLATS/app/db/db.ts", data: db(v === "1.9.5" ? 1 : 2) }]);
    zips[`${DL}/v${v}/SPLATS-${v}-win64.zip`] = zip;
    list.push(release(v, {}, { size: zip.length, digest: `sha256:${await sha256Hex(zip)}` }));
  }
  const get = ((u: string | URL | Request) => Promise.resolve(String(u).includes("/releases?") ? new Response(JSON.stringify(list)) : zips[String(u)] ? new Response(new Blob([zips[String(u)]])) : new Response("", { status: 404 }))) as typeof fetch;
  const make = async () => {
    const dir = await installDir();
    return { dir, u: new Updater({ installDir: dir, current: "1.9.9", repo: REPO, fetch: get, log, userAgent: "t", schema: 2 }) };
  };
  const a = await make();
  assertEquals((await a.u.goBack()).state, "idle", "nothing before it was looked for");
  assertEquals((await a.u.findPrevious("1.9.7")).previous?.version, "1.9.7");
  assertEquals((await a.u.findPrevious("1.9.2")).previous?.version, "1.9.8", "before 1.9.3 the secrets cannot be read");
  assertEquals((await a.u.findPrevious(null)).previous?.version, "1.9.8");
  const s = await a.u.goBack();
  assertEquals([s.state, s.latest?.version, await Deno.readTextFile(join(a.dir, ".update", "ready"))], ["ready", "1.9.8", "1.9.8"]);
  const b = await make();
  await b.u.findPrevious("1.9.5");
  assertEquals([(await b.u.goBack()).error, await exists(join(b.dir, ".update", "ready"))], ["too_old", false]);
});

Deno.test("the steps of the database are counted in its source as they are in the code", async () => {
  const { MIGRATIONS } = await import("../app/db/db.ts");
  assertEquals(schemaOf(await Deno.readTextFile(new URL("../app/db/db.ts", import.meta.url))), MIGRATIONS.length);
});
