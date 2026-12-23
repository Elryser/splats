import { assertEquals } from "./_assert.ts";
import { ImageCache, imageKey } from "../app/images/cache.ts";
import { memoryLogger } from "../app/log.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const H = "7b3cf118bd9f45d141cd6db0ee75b06e697fa83945c7fe1e6f8483de6a591f5f";
const SIGNED = `https://api.lp1.av5ja.srv.nintendo.net/resources/prod/v3/stage_img/banner/low_resolution/${H}_3.png?Expires=1799539200&Signature=abc~def&Key-Pair-Id=K1`;

Deno.test("imageKey strips the signed query and the version prefix", () => {
  assertEquals(imageKey(SIGNED), `stage_img/banner/low_resolution/${H}_3.png`);
  assertEquals(
    imageKey(`https://splatoon3.ink/assets/splatnet/v2/stage_img/icon/low_resolution/${H}_0.png`),
    `stage_img/icon/low_resolution/${H}_0.png`,
  );
});

Deno.test("imageKey refuses traversal and other extensions", () => {
  assertEquals(imageKey("https://x/resources/prod/v3/../../secret.png"), null);
  assertEquals(imageKey("https://x/resources/prod/v3/a/b.exe"), null);
  assertEquals(imageKey("https://x/no-version/a.png"), null);
  assertEquals(imageKey("not a url"), null);
});

function cache(fail: (url: string) => boolean = () => false) {
  const calls: string[] = [];
  const dir = Deno.makeTempDirSync();
  const c = new ImageCache(dir, (url) => {
    calls.push(url);
    return fail(url) ? Promise.reject(new Error("403")) : Promise.resolve(new Uint8Array([137, 80, 78, 71]));
  }, memoryLogger());
  return { c, calls };
}

Deno.test("image cache downloads once", async () => {
  const { c, calls } = cache();
  const key = c.want(SIGNED)!;
  assertEquals(await c.drain(), { ok: 1, failed: 0 });
  assertEquals(c.has(key), true);
  c.want(SIGNED.replace("abc", "xyz"));
  assertEquals(await c.drain(), { ok: 0, failed: 0 });
  assertEquals(calls.length, 1);
});

Deno.test("image cache skips a key whose url failed until a new url arrives", async () => {
  const { c, calls } = cache((u) => u.includes("Expires=1799539200"));
  c.want(SIGNED);
  assertEquals(await c.drain(), { ok: 0, failed: 1 });
  c.want(SIGNED);
  assertEquals(await c.drain(), { ok: 0, failed: 0 });
  assertEquals(calls.length, 1);
  const fresh = SIGNED.replace("1799539200", "1800000000");
  const key = c.want(fresh)!;
  assertEquals(await c.drain(), { ok: 1, failed: 0 });
  assertEquals(c.has(key), true);
});

Deno.test("an image looked at for the first time is fetched once, then read from the disk", async () => {
  const { c, calls } = cache((u) => u.includes("gone")), [a, b] = await Promise.all([c.open("badge/One.png", "https://x/One.png"), c.open("badge/One.png", "https://x/One.png")]);
  assertEquals([a.length, b.length, calls.length, c.has("badge/One.png")], [4, 4, 1, true]);
  assertEquals(await c.open("badge/Two.png", "https://x/gone").then(() => "", (e) => e.message), "403");
  assertEquals(c.has("badge/Two.png"), false);
});

const PORT = 47321;
const get = (path: string) => new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}` } });

Deno.test("img route serves a cached image", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const key = `stage_img/icon/low_resolution/${H}_0.png`;
  await Deno.mkdir(app.images.file(key).replace(/[\\/][^\\/]+$/, ""), { recursive: true });
  await Deno.writeFile(app.images.file(key), new Uint8Array([137, 80, 78, 71]));
  const r = await handle(get(`/img/${key}`), app, PORT);
  assertEquals(r.status, 200);
  assertEquals(r.headers.get("content-type"), "image/png");
  assertEquals(r.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assertEquals((await r.arrayBuffer()).byteLength, 4);
  assertEquals((await handle(get(`/img/stage_img/missing_0.png`), app, PORT)).status, 404);
  app.close();
});

Deno.test("img route refuses traversal", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const r = await handle(get(`/img/stage_img/..%5C..%5Csplats.png`), app, PORT);
  assertEquals(r.status, 404);
  await r.body?.cancel();
  app.close();
});

Deno.test("imageKey keeps the Switch user icon from the Nintendo account CDN", () => {
  assertEquals(
    imageKey("https://cdn-image-e0d67c509fb203858ebcb2fe3f88c2aa.baas.nintendo.com/1/a1b2c3d4e5f60718"),
    "user_icon/1_a1b2c3d4e5f60718.png",
  );
  assertEquals(imageKey("https://cdn-image-x.baas.nintendo.com/1/a.b%2Fc"), null);
});

Deno.test("image cache accepts an explicit key", async () => {
  const { c, calls } = cache();
  assertEquals(c.want("https://example.org/any/path/x.svg", "mode_icon/x.svg"), "mode_icon/x.svg");
  await c.drain();
  assertEquals(c.has("mode_icon/x.svg"), true);
  assertEquals(calls.length, 1);
});

Deno.test("img route sniffs jpeg and locks svg down", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const put = async (key: string, bytes: Uint8Array) => {
    await Deno.mkdir(app.images.file(key).replace(/[\\/][^\\/]+$/, ""), { recursive: true });
    await Deno.writeFile(app.images.file(key), bytes);
  };
  await put("user_icon/1_abc.png", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]));
  await put("mode_icon/x.svg", new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"));
  const jpg = await handle(get("/img/user_icon/1_abc.png"), app, PORT);
  assertEquals(jpg.headers.get("content-type"), "image/jpeg");
  await jpg.body?.cancel();
  const svg = await handle(get("/img/mode_icon/x.svg"), app, PORT);
  assertEquals(svg.headers.get("content-type"), "image/svg+xml");
  assertEquals(svg.headers.get("content-security-policy"), "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  await svg.body?.cancel();
  app.close();
});

Deno.test("mode icons are wanted under stable keys", async () => {
  const { wantModeIcons } = await import("../app/images/mode_icons.ts");
  const { c, calls } = cache();
  assertEquals(wantModeIcons(c), ["mode_icon/x.svg", "mode_icon/bankara.svg", "mode_icon/regular.svg", "mode_icon/private.svg", "mode_icon/event.svg"]);
  await c.drain();
  assertEquals(calls.every((u) => u.startsWith("https://raw.githubusercontent.com/misenhower/splatoon3.ink/")), true);
});

Deno.test("a badge's picture comes from the game's table only, and is kept", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), calls: string[] = [];
  (app.images as unknown as { fetchBytes: (u: string) => Promise<Uint8Array> }).fetchBytes = (u) => (calls.push(u), Promise.resolve(new Uint8Array([0x89, 0x50, 0x4e, 0x47])));
  const see = async (name: string) => {
    const r = await handle(get(`/img/badge/${name}.png`), app, PORT);
    await r.body?.cancel();
    return r.status;
  };
  assertEquals([await see("PlayerRank_Lv00"), await see("PlayerRank_Lv00"), await see("Unknown_Lv00"), await see("..%2FPlayerRank_Lv00")], [200, 200, 404, 404]);
  assertEquals(calls, ["https://raw.githubusercontent.com/Leanny/splat3/main/images/badge/Badge_PlayerRank_Lv00.png"]);
  app.close();
});
