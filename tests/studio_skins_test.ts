import { assert_, assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { cleanZones, kindOf, MAX_SKINS, Skins } from "../app/studio/skins.ts";
import { INKS, partsOf, PARTS, plainId, readable, screenOf, template, ZONES } from "../app/ui/js/skin.js";

// The player's own pictures on the screen given to OBS (1.9.7).
const webp = (n = 40) => Uint8Array.from({ length: n }, (_, i) => "RIFF\0\0\0\0WEBPVP8 ".charCodeAt(i) || i), enc = (s: string) => new TextEncoder().encode(s);
const at = async () => new Skins(join(await Deno.makeTempDir(), "skins"));

Deno.test("every part has a template that says where each live text goes, by its name", () => {
  for (const k of Object.keys(PARTS)) {
    const p = PARTS[k], svg = template(k, { notes: ["read me"], sample: { "name-a": "A & <B>" } }), ids = [...svg.matchAll(/<g id="([^"]+)"/g)].map((m) => m[1]);
    assert_(svg.startsWith("<svg xmlns=") && svg.includes(`viewBox="0 0 ${p.w} ${p.h}"`) && !svg.includes("NaN") && !svg.includes("undefined"), k);
    assertEquals(Object.keys(p.zones).filter((z) => !ids.includes(z) || !(z in ZONES)), [], k);
    for (const [id, z] of Object.entries(p.zones) as [string, { x: number; y: number; w: number; h: number }][]) assert_(z.x >= 0 && z.y >= 0 && z.x + z.w <= p.w && z.y + z.h <= p.h, `${k} ${id}`);
    assertEquals(INKS.filter((i) => p[i as "a"] && !ids.includes(`color-${i}`)), []);
    assert_(!svg.includes("A & <B>"));
  }
  // A place without a text of its own says what it is; a picture has no room for the notes.
  assert_(template("score", { zones: { "logo-a": "Logo" }, notes: ["read me"] }).includes(">Logo</text>") && !template("score", { notes: ["read me"] }, { notes: false }).includes("read me"));
  assertEquals([partsOf("solo").includes("score"), partsOf("set").includes("solo"), partsOf("solo").includes("pause")], [false, false, true]);
});

Deno.test("a layer keeps its name through the drawing programs", () => {
  assertEquals(["name-a", "name-a_1_", "name_x2D_a", "name-a-2", "Name A", "caster-1", "caster-2-3", "color-a", "COLOR_B", "Layer 1", "", "guides"].map(plainId), ["name-a", "name-a", "name-a", "name-a", "name-a", "caster-1", "caster-2", "color-a", "color-b", null, null, "guides"]);
});

Deno.test("a full screen has its own picture, else the one of all of them; a text stays readable on any ink", () => {
  const all = { layers: {} }, pause = { layers: {} };
  assertEquals([screenOf({ all, pause }, "pause"), screenOf({ all, pause }, "end"), screenOf({ all }, "live"), screenOf(null, "end"), screenOf({ start: all }, "start", "solo")], ["pause", "all", null, null, null]);
  assertEquals([readable("#FFFFFF", "#4F7BFF"), readable("#FFFFFF", "#FFC23D"), readable("#0D0D0F", "#1B1B60"), readable("#0D0D0F", "#D6F53D")], ["#FFFFFF", "#0D0D0F", "#FFFFFF", "#0D0D0F"]);
});

Deno.test("only pictures come in, told by their first bytes", () => {
  assertEquals([kindOf(webp()), kindOf(enc("<svg onload=alert(1)>")), kindOf(enc("<html>")), kindOf(enc("GIF89a....")), kindOf(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])), kindOf(enc("....ftypisom"))], ["webp", null, null, "gif", "webm", "mp4"]);
  const z = cleanZones({ "name-a": { x: 10.123, y: 5, w: 99999, h: 20, size: "big", color: "red;}", font: 'Futura"; url(x)', align: "x", on: "a" }, nope: { x: 1, y: 1, w: 1, h: 1 }, "score-a": { x: 1 } }, "score");
  assertEquals(z, { "name-a": { x: 10.1, y: 5, w: 1120, h: 20, font: "Futura urlx", align: "l", on: "a" } });
});

Deno.test("a skin is kept whole in its folder: put, put again, coloured, dropped, and read again after a restart", async () => {
  const dir = join(await Deno.makeTempDir(), "skins"), k = new Skins(dir), s = (await k.create("  Ma <b>ligue</b>  "))!;
  assertEquals([s.name, await k.put(s.id, "score", { under: webp(), a: webp(50), zz: webp() }, { zones: { "name-a": { x: 1, y: 2, w: 30, h: 40 } }, from: "drawing" })], ["Ma bligueb", null]);
  assertEquals([await k.put(s.id, "score", { under: enc("<svg/>") }, {}), await k.put(s.id, "nope", { under: webp() }, {}), await k.put("aaaaaaaa", "score", { under: webp() }, {}), await k.put(s.id, "score", {}, {})], ["skin_type", "not_found", "not_found", "skin_type"]);
  await k.ink(s.id, "score", "#ff0000");
  const again = new Skins(dir), [r] = await again.list(), p = r.parts.score;
  assertEquals([r.name, Object.keys(p.layers).sort(), p.from, p.ink, p.zones["name-a"].w], ["Ma bligueb", ["a", "under"], "drawing", "#FF0000", 30]);
  const got = await again.file(s.id, p.layers.under);
  assertEquals([got!.headers.get("content-type"), got!.headers.get("x-content-type-options"), (await got!.arrayBuffer()).byteLength], ["image/webp", "nosniff", 40]);
  assertEquals([await again.file(s.id, "../splats.db"), await again.file("..", p.layers.under), await again.file(s.id, "skin.json")], [null, null, null]);
  // Another picture takes the place of the first one, whose files go away.
  await again.put(s.id, "score", { over: webp(60) }, { from: "picture" });
  assertEquals([[...Deno.readDirSync(join(dir, s.id))].length, again.bytes(s.id) > 60], [2, true]);
  await again.drop(s.id, "score");
  assertEquals([Object.keys((await again.list())[0].parts), [...Deno.readDirSync(join(dir, s.id))].map((f) => f.name)], [[], ["skin.json"]]);
  await again.remove(s.id);
  assertEquals([(await again.list()).length, [...Deno.readDirSync(dir)].length], [0, 0]);
});

Deno.test("given to somebody else as one file; what is not a skin, or hides something, is refused", async () => {
  const k = await at(), s = (await k.create("Récif"))!;
  await k.put(s.id, "pause", { under: webp() }, { from: "picture" });
  const file = (await k.pack(s.id))!, other = await at(), got = await other.open(file.bytes as Uint8Array<ArrayBuffer>);
  assert_(typeof got === "object" && got.id !== s.id && got.name === "Récif" && Object.keys(got.parts).join() === "pause");
  assertEquals(await other.open(enc("not a zip") as Uint8Array<ArrayBuffer>), "skin_bad");
  // A script under the name of a picture is not kept, and a skin without a picture is none.
  const { makeZip } = await import("../app/diag/diagnostics.ts"), name = "pause-under-abcdef.webp";
  const bad = makeZip({ "skin.json": enc(JSON.stringify({ name: "x", parts: { pause: { layers: { under: name, a: "../../x.webp" }, zones: {} } } })), [name]: enc("<script>") });
  assertEquals(await other.open(bad as Uint8Array<ArrayBuffer>), "skin_bad");
  for (let i = (await other.list()).length; i < MAX_SKINS; i++) await other.create(`${i}`);
  assertEquals([await other.create("one more"), await other.open(file.bytes as Uint8Array<ArrayBuffer>)], [null, "skin_many"]);
});

Deno.test("through the page: a first look, its pictures, on air, saved as a file and opened again; the phone only looks", async () => {
  const { createApp } = await import("../app/app.ts"), { handle } = await import("../app/server/server.ts"), { readZip } = await import("../app/diag/diagnostics.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), host = "127.0.0.1:47393";
  const ask = async (path: string, body?: unknown, readOnly = false) => {
    const form = body instanceof FormData || body instanceof Uint8Array, res = await handle(new Request(`http://${host}/api/studio${path}`, { method: body === undefined ? "GET" : "POST", headers: { "x-splats": "1", host, ...(form ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : form ? body as BodyInit : JSON.stringify(body) }), app, 47393, { readOnly });
    return res;
  }, data = async (r: Response | Promise<Response>) => await (await r).json();
  const made = await data(ask("/skins", { make: true })), id = made.made, form = new FormData();
  assertEquals([made.show.look.skin, made.skins.length, made.skins[0].name], [id, 1, "Mon habillage"]);
  assertEquals((await data(ask("/air"))).skin, null, "nothing in it yet: the screens stay SPLATS's");
  form.append("about", JSON.stringify({ zones: { "name-a": { x: 5, y: 5, w: 100, h: 40, size: 20, color: "#112233", align: "c", on: "a" } }, from: "drawing" }));
  form.append("under", new Blob([webp()]), "under");
  form.append("a", new Blob([webp(44)]), "a");
  assertEquals((await ask(`/skins/${id}/score`, form)).status, 200);
  const air = await data(ask("/air")), p = air.skin.parts.score;
  assertEquals([Object.keys(p.layers).sort(), p.zones["name-a"].color, p.from, p.ink], [["a", "under"], "#112233", "drawing", null]);
  // OBS on a second PC, or the phone: the pictures, and nothing to change.
  const path = p.layers.under.slice("/api/studio".length), far = await ask(path, undefined, true);
  assertEquals([far.status, far.headers.get("content-type"), (await far.arrayBuffer()).byteLength], [200, "image/webp", 40]);
  for (const [q, b] of [["/skins", { id: null }], [`/skins/${id}/score`, { remove: true }], [`/skins/${id}.zip`, undefined]] as [string, unknown][]) {
    const r = await ask(q, b, true);
    assertEquals([q, r.status], [q, 403]);
    await r.body?.cancel();
  }
  assertEquals((await data(ask(`/skins/${id}/score`, { ink: "#abcdef" }))).skins[0].parts.score.ink, "#ABCDEF");
  const bad = new FormData();
  bad.append("under", new Blob(["<svg onload='alert(1)'/>"]), "under");
  assertEquals(await data(ask(`/skins/${id}/live`, bad)), { code: "skin_type" });
  // Kept as a file, opened again: another one, worn at once.
  const zip = new Uint8Array(await (await ask(`/skins/${id}.zip`)).arrayBuffer()), again = await data(ask("/skins/open", zip));
  assertEquals([again.skins.length, again.show.look.skin === again.made, again.made !== id], [2, true, true]);
  assertEquals(await data(ask("/skins/open", enc("nothing"))), { code: "skin_bad" });
  // Taken away while it is worn: SPLATS's own screens come back.
  const gone = await data(ask("/skins", { id: again.made, remove: true }));
  assertEquals([gone.skins.length, gone.show.look.skin], [1, null]);
  // The templates, one by one or together, named in the player's language.
  const one = await ask("/template/score.svg"), all = readZip(new Uint8Array(await (await ask("/templates.zip")).arrayBuffer()));
  assert_((await one.text()).includes('<g id="name-a">') && one.headers.get("content-disposition")!.includes(encodeURIComponent("Tableau des scores")));
  assertEquals([Object.keys(all).length, Object.keys(all)[0]], [partsOf("set").length, "Tableau des scores.svg"]);
  assertEquals((await ask("/template/nope.svg")).status, 404);
  app.close();
});
