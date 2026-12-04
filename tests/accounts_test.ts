import { assertEquals } from "./_assert.ts";
import { type AccountBackend, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "./fixtures/gen.ts";

const exists = async (f: string) => {
  try {
    await Deno.stat(f);
    return true;
  } catch {
    return false;
  }
};

/** Logs in whoever the callback link names (…#who=alice); each player gets their own fixture profile. */
function backend(): AccountBackend {
  return {
    isLoggedIn: exists,
    startLogin: () => Promise.resolve({ url: "https://accounts.nintendo.com/connect", verifier: "v" }),
    async finishLogin(stateFile, _verifier, url) {
      await Deno.mkdir(stateFile.replace(/[\\/][^\\/]+$/, ""), { recursive: true });
      await Deno.writeTextFile(stateFile, JSON.stringify({ who: url.split("who=")[1] }));
    },
    makeSource(stateFile) {
      const who = JSON.parse(Deno.readTextFileSync(stateFile)).who as string;
      const fx = generateFixtures(42);
      fx.profile = { ...fx.profile, name: who, nameId: "1234" };
      return new FakeSource(fx);
    },
  };
}

const link = (who: string) => `npf71b963c1b7b6d119://auth#session_token_code=x&who=${who}`;
const PORT = 47321;
const get = (path: string) => new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}` } });

async function twoAccounts() {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), startTimers: false, backend: backend() });
  await app.loginStart();
  await app.loginFinish(link("alice"));
  await app.sync!.runOnce();
  await app.loginStart({ add: true });
  await app.loginFinish(link("bob"));
  await app.sync!.runOnce();
  return app;
}

Deno.test("second account gets its own state and sync", async () => {
  const app = await twoAccounts();
  const list = await app.accounts();
  assertEquals(list.map((a) => [a.id, a.name, a.loggedIn, a.active]), [
    ["default", "alice", true, false],
    ["a2", "bob", true, true],
  ]);
  assertEquals(app.syncs.size, 2);
  app.close();
});

Deno.test("switching account changes the data the api returns", async () => {
  const app = await twoAccounts();
  await app.setActive("default");
  assertEquals((await (await handle(get("/api/status"), app, PORT)).json()).account.name, "alice");
  await app.setActive("a2");
  assertEquals((await (await handle(get("/api/status"), app, PORT)).json()).account.name, "bob");
  app.close();
});

Deno.test("logout keeps matches", async () => {
  const app = await twoAccounts();
  const before = app.repo.countMatches({ accountId: "default" });
  await app.logout("default");
  assertEquals(app.repo.countMatches({ accountId: "default" }), before);
  assertEquals((await app.accounts()).find((a) => a.id === "default")?.loggedIn, false);
  assertEquals(app.syncs.has("default"), false);
  app.close();
});

Deno.test("logout of the active account activates another logged-in account", async () => {
  const app = await twoAccounts();
  await app.logout("a2");
  assertEquals(app.accountId, "default");
  assertEquals(app.sync, app.syncs.get("default"));
  app.close();
});

Deno.test("adding an already known account reuses it", async () => {
  const app = await twoAccounts();
  await app.loginStart({ add: true });
  await app.loginFinish(link("alice"));
  const list = await app.accounts();
  assertEquals(list.map((a) => a.id), ["default", "a2"]);
  assertEquals(app.accountId, "default");
  assertEquals(list.every((a) => a.loggedIn), true);
  app.close();
});
