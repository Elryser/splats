// Secrets at rest (1.9.3): the Nintendo sign-in, the AI key, the OBS password, the Discord address and the phone's key
// are unreadable in SPLATS's files without the key that Windows keeps for the player's session.
import { assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { createApp } from "../app/app.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { isSealed, SECRET_META, Vault } from "../app/vault.ts";
import { isLoggedIn, sealStates, StateFile } from "../app/collect/state_file.ts";
import { readObs } from "../app/studio/service.ts";
import { LOCAL_META } from "../app/backup/backup.ts";

const assert = (ok: boolean, what = "") => assertEquals([ok, what], [true, what]);
const KEY = "0123456789abcdef".repeat(4), OTHER = "fedcba9876543210".repeat(4);
const vault = (hex = KEY) => Vault.fromHex(hex)!;
const TOKEN = "eyJTOKENNINTENDO.abc.def";
const state = { loginState: { sessionToken: TOKEN, gToken: "GTOKENSECRET", bulletToken: "BULLETSECRET" }, nxapiConsent: true };

/** Every byte of every file under a folder, as text. */
async function everything(dir: string): Promise<string> {
  let out = "";
  for await (const e of Deno.readDir(dir)) {
    const p = join(dir, e.name);
    out += e.isDirectory ? await everything(p) : new TextDecoder("latin1").decode(await Deno.readFile(p));
  }
  return out;
}

Deno.test("a sealed text opens with its key and its name only, and never reads the same twice", () => {
  const v = vault(), a = v.seal("clé secrète é", "ai"), b = v.seal("clé secrète é", "ai");
  assert(isSealed(a) && !isSealed("clé secrète é"));
  assert(a !== b);
  assertEquals([v.open(a, "ai"), v.open(b, "ai")], ["clé secrète é", "clé secrète é"]);
  assertEquals([vault(OTHER).open(a, "ai"), v.open(a, "obs"), v.open(a.slice(0, -6) + "AAAA==", "ai"), v.open("sealed:1:", "ai"), v.open("{}", "ai")], [null, null, null, null, null]);
});

Deno.test("the key comes from SPLATS.exe once, and does not stay in the environment", () => {
  Deno.env.set("SPLATS_KEY", KEY);
  const v = Vault.fromEnv()!;
  assertEquals(Deno.env.get("SPLATS_KEY"), undefined);
  assertEquals(v.open(vault().seal("x", "ai"), "ai"), "x");
  assertEquals(Vault.fromEnv(), null);
  Deno.env.set("SPLATS_KEY", "too short");
  assertEquals(Vault.fromEnv(), null);
  assertEquals(Deno.env.get("SPLATS_KEY"), undefined);
});

Deno.test("the Nintendo sign-in: sealed on the disk, read back whole, as signed out without the key", async () => {
  const dir = await Deno.makeTempDir(), f = join(dir, "s3si-state.json");
  await new StateFile(f, vault()).write(state);
  const all = await everything(dir);
  for (const s of [TOKEN, "GTOKENSECRET", "BULLETSECRET"]) assert(!all.includes(s), s);
  assertEquals(await new StateFile(f, vault()).read(), state);
  assertEquals([await isLoggedIn(f, vault()), await isLoggedIn(f, vault(OTHER)), await isLoggedIn(f, null), await isLoggedIn(join(dir, "none"), vault())], [true, false, false, false]);
  // Not opened: left as it is, never replaced by an empty one.
  let failed = false;
  await new StateFile(f, null).read().catch((e) => failed = !(e instanceof Deno.errors.NotFound));
  assert(failed);
  assertEquals(await everything(dir), all);
  // Without a key (development, no SPLATS.exe): as before.
  await new StateFile(f, null).write(state);
  assertEquals([await isLoggedIn(f, null), await isLoggedIn(f, vault())], [true, true]);
});

Deno.test("an old sign-in in plain text is sealed once, every account, what a crash left behind goes", async () => {
  const dir = await Deno.makeTempDir();
  for (const id of ["default", "a2", "empty"]) await Deno.mkdir(join(dir, id));
  for (const id of ["default", "a2"]) await Deno.writeTextFile(join(dir, id, "s3si-state.json"), JSON.stringify(state, undefined, 2));
  await Deno.writeTextFile(join(dir, "a2", "s3si-state.json.swap"), JSON.stringify(state));
  assertEquals(await sealStates(dir, null), 0);
  assert((await everything(dir)).includes(TOKEN));
  assertEquals(await sealStates(dir, vault()), 2);
  const all = await everything(dir);
  assert(!all.includes(TOKEN) && !all.includes("GTOKENSECRET"));
  for (const id of ["default", "a2"]) assertEquals(await new StateFile(join(dir, id, "s3si-state.json"), vault()).read(), state);
  assertEquals(await sealStates(dir, vault()), 0);
  assertEquals(await everything(dir), all);
});

const SECRETS = { ai: "sk-CLEIASECRETE", obs: "MOTDEPASSEOBS", discord: "https://discord.com/api/webhooks/1/WEBHOOKSECRET", phone: "CLETELEPHONE", bot: "JETONDUBOT" };
const raw = (r: Repo, k: string) => (r.db.prepare("SELECT v FROM meta WHERE k = ?").get(k) as { v: string } | undefined)?.v ?? null;

Deno.test("keys and passwords of the settings: sealed in the database, no trace of the old ones", async () => {
  const dir = await Deno.makeTempDir(), path = join(dir, "splats.db");
  assertEquals(SECRET_META.toSorted(), Object.keys(SECRETS).toSorted());
  assert(SECRET_META.every((k) => LOCAL_META.includes(k)), "a secret never goes into a backup");
  const old = new Repo(openDb(path));
  // Written, changed and lengthened many times, among other things: copies stay in the pages of the file.
  for (let i = 0; i < 40; i++) {
    for (const [k, v] of Object.entries(SECRETS)) old.setMeta(k, JSON.stringify({ v, pad: "x".repeat(i * 97 % 3000) }));
    old.setMeta(`other${i}`, "y".repeat(500 + i * 40));
    if (i % 3 === 0) old.deleteMeta(`other${i - 3}`);
  }
  old.setMeta("lang", "fr-FR");
  old.db.close();
  assert((await everything(dir)).includes("CLEIASECRETE"));

  const repo = new Repo(openDb(path), vault());
  const others = (repo.db.prepare("SELECT count(*) n FROM meta").get() as { n: number }).n;
  assertEquals(repo.sealSecrets(), 5);
  assertEquals(repo.sealSecrets(), 0);
  assertEquals((repo.db.prepare("SELECT count(*) n FROM meta").get() as { n: number }).n, others);
  for (const [k, v] of Object.entries(SECRETS)) assertEquals([JSON.parse(repo.getMeta(k)!).v, isSealed(raw(repo, k)!)], [v, true]);
  assertEquals([repo.getMeta("lang"), raw(repo, "lang")], ["fr-FR", "fr-FR"]);
  repo.setMeta("ai", JSON.stringify({ key: "sk-NOUVELLE" }));
  assertEquals(JSON.parse(repo.getMeta("ai")!).key, "sk-NOUVELLE");
  repo.db.close();
  const all = await everything(dir);
  for (const s of [...Object.values(SECRETS), "sk-NOUVELLE"]) assert(!all.includes(s), s);
  // Another PC, another session: as if nothing had been set.
  const away = new Repo(openDb(path), vault(OTHER));
  assertEquals([away.getMeta("ai"), away.getMeta("obs"), away.getMeta("lang"), away.sealSecrets()], [null, null, "fr-FR", 0]);
  away.db.close();
});

// The rights SPLATS.exe gives the engine, and no more.
Deno.test({
  name: "SPLATS starts on the files of 1.9.2: everything is sealed, everything still works, also after a restored backup",
  permissions: { read: true, write: true, env: true, sys: true, net: true, run: ["explorer.exe"] },
  async fn() {
    const dataDir = await Deno.makeTempDir();
    const before = await createApp({ dataDir, demo: true, startTimers: false });
    await before.sync!.runOnce();
    before.repo.setMeta("obs", JSON.stringify({ on: true, password: SECRETS.obs }));
    before.repo.setMeta("discord", JSON.stringify({ webhook: SECRETS.discord }));
    before.repo.setMeta("ai", JSON.stringify({ provider: "gemini", key: SECRETS.ai }));
    before.close();
    const account = join(dataDir, "accounts", "default");
    await Deno.mkdir(account, { recursive: true });
    await Deno.writeTextFile(join(account, "s3si-state.json"), JSON.stringify(state));

    const app = await createApp({ dataDir, demo: true, startTimers: false, vault: vault() });
    assertEquals([readObs(app.repo).password, JSON.parse(app.repo.getMeta("ai")!).key], [SECRETS.obs, SECRETS.ai]);
    assertEquals(await new StateFile(join(account, "s3si-state.json"), vault()).read(), state);
    const bytes = await app.backup();
    await app.restore(bytes);
    assertEquals([readObs(app.repo).password, isSealed(raw(app.repo, "obs")!)], [SECRETS.obs, true]);
    app.close();
    const all = await everything(dataDir);
    for (const s of [TOKEN, SECRETS.obs, "WEBHOOKSECRET", SECRETS.ai]) assert(!all.includes(s), s);
  },
});
