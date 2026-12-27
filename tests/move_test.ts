import { assertEquals } from "./_assert.ts";
import { SECRET_META } from "../app/vault.ts";
import { homeAddresses, Mover, pack, unpack } from "../app/move/move.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { lanHandler, savePhone, readPhone } from "../app/server/phone.ts";

Deno.test("the code holds the address of the new PC at home and a secret, and forgives how it is typed", () => {
  for (const ip of ["192.168.1.47", "10.0.12.200", "172.20.3.4"]) {
    const c = pack(ip, 0xabcdef)!;
    assertEquals([c.length, unpack(c)], [11, { ip, secret: 0xabcdef }], ip);
    assertEquals(unpack(` ${c.toLowerCase().replace("-", " ")} `)?.ip, ip);
  }
  assertEquals([pack("8.8.8.8", 1), unpack("HELLO"), unpack("")], [null, null, null], "never outside of the house");
  const c = pack("192.168.1.10", 5)!;
  assertEquals(unpack(c.replaceAll("0", "O").replaceAll("1", "I"))?.ip, "192.168.1.10", "O for 0, I for 1");
});

Deno.test("the addresses offered: the house first, not those of virtual machines and VPNs", () => {
  const net = (name: string, address: string, family = "IPv4") => ({ name, address, family } as Deno.NetworkInterfaceInfo);
  assertEquals(homeAddresses([net("vEthernet (WSL)", "172.24.0.1"), net("Tailscale", "100.90.1.2"), net("Ethernet", "10.0.0.7"), net("Wi-Fi", "192.168.1.20"), net("Wi-Fi", "fe80::1", "IPv6"), net("VirtualBox Host-Only", "192.168.56.1"), net("lo", "127.0.0.1")]), ["192.168.1.20", "10.0.0.7"]);
});

const two = async (port: number) => {
  const old = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), fresh = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await old.sync!.runOnce();
  for (const k of SECRET_META) old.repo.setMeta(k, "secret-of-the-old-pc");
  return { old, fresh, from: new Mover(old, { port }), to: new Mover(fresh, { port, addresses: () => ["127.0.0.1"] }) };
};

Deno.test("from the old PC to the new one: the matches, not the secrets, and the door closes behind", async () => {
  const { old, fresh, from, to } = await two(47401), n = old.repo.countMatches({ accountId: old.accountId! });
  assertEquals([n > 100, fresh.repo.countMatches({ accountId: "demo" })], [true, 0]);
  const open = to.receive();
  assertEquals([open.role, open.step, open.codes!.length], ["to", "waiting", 1]);
  const sent = await from.send(open.codes![0]);
  assertEquals([sent.step, sent.matches, to.state()!.step, to.state()!.matches], ["done", n, "done", n]);
  assertEquals([fresh.repo.countMatches({ accountId: "demo" }), SECRET_META.map((k) => fresh.repo.getMeta(k)).includes("secret-of-the-old-pc")], [n, false]);
  await new Promise((r) => setTimeout(r, 900));
  assertEquals(await fetch("http://127.0.0.1:47401/move/hello").then(() => "open", () => "closed"), "closed");
});

Deno.test("a wrong code opens nothing, and the door closes after a few tries", async () => {
  const { from, to, fresh } = await two(47402), code = to.receive().codes![0], wrong = pack("127.0.0.1", unpack(code)!.secret ^ 1)!;
  assertEquals((await from.send("not a code")).error, "bad_code");
  for (let i = 0; i < 4; i++) assertEquals((await from.send(wrong)).error, "wrong_code");
  assertEquals(to.state()!.step, "waiting");
  assertEquals((await from.send(wrong)).error, "wrong_code");
  assertEquals([to.state()!.step, to.state()!.error], ["failed", "too_many"]);
  assertEquals([["closed", "not_found"].includes((await from.send(code)).error!), fresh.repo.countMatches({ accountId: "demo" })], [true, 0]);
});

Deno.test("nothing can be read on the way, and a new PC with an older SPLATS is told so first", async () => {
  const { from, to } = await two(47403), code = to.receive().codes![0], seen: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
    if (String(u).endsWith("/move/send")) {
      const b = new Uint8Array(await new Response(o!.body as BodyInit).arrayBuffer());
      seen.push(new TextDecoder("latin1").decode(b).includes("splats-backup") || (b[0] === 0x1f && b[1] === 0x8b) ? "clear" : "sealed");
      return real(u, { ...o, body: b });
    }
    return real(u, o);
  }) as typeof fetch;
  try {
    assertEquals([(await from.send(code)).step, seen], ["done", ["sealed"]]);
  } finally {
    globalThis.fetch = real;
  }
  const again = new Mover((await two(47404)).fresh, { port: 47404, addresses: () => ["127.0.0.1"], version: "1.0.0" });
  assertEquals((await new Mover((await two(47404)).old, { port: 47404 }).send(again.receive().codes![0])).error, "update_first");
  again.stop();
});

Deno.test("someone who answers in place of the new PC, without the code, gets nothing", async () => {
  const { from } = await two(47406), asked: string[] = [];
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair, pub = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))));
  const other = Deno.serve({ hostname: "127.0.0.1", port: 47406, onListen: () => {} }, async (req) => {
    const path = new URL(req.url).pathname;
    asked.push(path);
    await req.body?.cancel();
    return Response.json(path === "/move/hello" ? { app: "SPLATS", v: "9.9.9", pub } : { ok: btoa("anything that is long enough to look sealed") });
  });
  try {
    assertEquals((await from.send(pack("127.0.0.1", 0x123456)!)).step, "failed");
    assertEquals(asked, ["/move/hello", "/move/check"], "the backup has not left");
  } finally {
    await other.shutdown();
  }
});

Deno.test("the page: receive, send, stop; and a phone never sees the code", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47331;
  app.mover = new Mover(app, { port: 47405, addresses: () => ["192.168.1.5"] });
  const ask = async (path: string, method = "GET", body?: unknown) => await (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "content-type": "application/json", "x-splats": "1" }, body: body ? JSON.stringify(body) : undefined }), app, PORT)).json();
  assertEquals((await ask("/api/move")).state, null);
  assertEquals((await ask("/api/move/receive", "POST", {})).state.step, "waiting");
  savePhone(app.repo, { enabled: true, newKey: true });
  const phone = lanHandler(app, PORT, () => readPhone(app.repo)), cookie = `splats_k=${readPhone(app.repo).key}`;
  for (const p of ["/api/move", "/api/import"]) assertEquals((await phone(new Request(`http://192.168.1.5:47322${p}`, { headers: { cookie } }))).status, 403, p);
  assertEquals((await ask("/api/move/stop", "POST", {})).state, null);
});
