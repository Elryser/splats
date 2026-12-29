import { assert_, assertEquals } from "./_assert.ts";
import { deflateSync } from "node:zlib";
import { createApp } from "../app/app.ts";
import type { RawXRanking } from "../app/collect/records.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const ID = btoa("Weapon-9990"), FILE = "weapon_illust/abc_1.png";
/** A small picture of a weapon of our own, as a PNG. */
function png(): Uint8Array {
  const w = 16, h = 16, raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([x * 15, y * 15, 90, x > 3 && x < 12 ? 255 : 0], y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length), v = new DataView(out.buffer);
    v.setUint32(0, body.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(body, 8);
    return out;
  }, head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, w), v.setUint32(4, h), head.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array())];
  return Uint8Array.from(parts.flatMap((p) => [...p]));
}

Deno.test("1.9.8: a weapon this PC has never met has its picture all the same, asked once a week; the live reading takes it as soon as it is there", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), src = app.sync!.source as Any;
  let asked = 0, fails = true;
  src.getWeaponTops = (region: string, rule: string): Promise<RawXRanking> => {
    asked++;
    if (fails) return Promise.reject(new Error("later"));
    return Promise.resolve({ id: "s", name: "s", region, rule, page: 1, entries: [{ rank: 1, power: 3000, name: "Kiri", nameId: null, byname: null, weaponId: ID, weaponName: "Arme rare", weaponImg: `https://api.example.net/resources/prod/v3/${FILE}`, nameplate: null }] } as Any);
  };
  const before = (await app.live.pictures()).size, now = Date.now();
  await app.everyWeapon(now);
  await app.everyWeapon(now + 60_000);
  assertEquals([asked, app.repo.lexicon().images.has(`weapon|${ID}`)], [1, false], "it failed: not again within the hour");
  fails = false;
  await app.everyWeapon(now + 2 * 3600_000);
  assertEquals([asked, app.repo.lexicon().images.get(`weapon|${ID}`)], [2, FILE]);
  await app.everyWeapon(now + 3 * 86_400_000);
  assertEquals(asked, 2);
  // Its file comes a moment later: the reading does not go without it for ever.
  assertEquals((await app.live.pictures()).has(ID), false);
  await Deno.mkdir(app.images.file(FILE).replace(/[^/\\]+$/, ""), { recursive: true });
  await Deno.writeFile(app.images.file(FILE), png());
  (app.live as Any).artAt = -1e9;
  const after = await app.live.pictures();
  assert_(after.has(ID) && after.size >= before + 1, `${before} ${after.size}`);
  app.close();
});
