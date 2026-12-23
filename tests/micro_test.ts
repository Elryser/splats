// Talking to SPLATS, the app's side (1.9.1, 1.9.2): the program that listens, what is downloaded, a conversation from end to end.
// What is understood and what is answered: assistant_test.ts.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type App, createApp } from "../app/app.ts";
import { type MicroState, MicroLink } from "../app/micro/link.ts";
import type { WindowOrder } from "../app/micro/brain.ts";
import { MODELS, Pack, VOSK } from "../app/micro/pack.ts";
import { cleanMicro, Micro, MICRO_DEFAULT } from "../app/micro/service.ts";
import { createLogger } from "../app/log.ts";
import { startServer } from "../app/server/server.ts";
import { sha256 } from "../app/update/updater.ts";
import type { Part } from "../app/coach/voice.ts";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const assertMatch = (s: string, r: RegExp) => assert(r.test(s), `${s} ≠ ${r}`);
/** The assistant as the repository has it: what the pack brings to the PC. */
const VOICE = fileURLToPath(new URL("../voice", import.meta.url));

async function withApp(fn: (app: App, now: Date) => Promise<void>) {
  const dir = await Deno.makeTempDir(), app = await createApp({ demo: true, dataDir: dir, startTimers: false });
  try {
    await app.sync!.syncNow();
    await app.schedules.refresh();
    const end = Math.max(...app.repo.allMatches({ accountId: app.accountId! }).map((r) => Date.parse(r.playedAt)));
    // A few minutes after the last match, which the demo puts an hour ago: never before the rotation of the moment.
    const first = Math.min(...app.schedules.all(new Date(0)).map((s) => Date.parse(s.start)));
    await fn(app, new Date(Math.max(end + 6 * 60_000, first + 60_000)));
  } finally {
    app.close();
    await Deno.remove(dir, { recursive: true });
  }
}

/** The conversation, with a program that is always there and hears what the test says. */
async function talk(fn: (hear: (text: string, how?: { name?: boolean; talking?: boolean; conf?: number }) => Promise<string>, m: Micro, app: App, did: string[]) => Promise<void>) {
  await withApp(async (app, now) => {
    const said: Part[][] = [], did: string[] = [], value = <T>(value: T) => ({ value });
    const ready = Object.create(Pack.prototype, { available: value(() => true), current: value(() => true), state: value(() => ({ brain: true, model: "fr-0.22", ready: true, old: false, progress: null, error: null })), sizes: value(() => ({ download: 0, disk: 0, text: 0 })), voiceDir: value(VOICE) }) as Pack;
    await app.saveSettings({ lang: "fr-FR" });
    const window = (o: WindowOrder) => (did.push(o.do === "open" ? `open ${o.page}` : o.do), setTimeout(() => m.shown({ n: o.n, ok: true, total: 2, items: ["Manta Maria", "x"], name: "Manta Maria" }), 1), true);
    const m = new Micro(app, { say: (p) => said.push(p), stop: () => did.push("stop"), window, show: (p) => did.push(`show ${p}`), pick: () => 0, pack: ready, now: () => now });
    app.micro.close();
    app.micro = m;
    const reader = m.link.stream().body!.getReader();
    (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        for (const l of new TextDecoder().decode(value).split("\n\n")) if (/^data: (open|pause|shut)/.test(l)) did.push(l.slice(6).replace("\t", " "));
      }
    })();
    // No advice here: it comes when it wants to.
    await app.saveSettings({ micro: { ...MICRO_DEFAULT, on: true, coach: 0 } });
    await m.apply();
    try {
      await fn(async (text, how = {}) => {
        const n = said.length;
        m.link.take("heard", { name: how.name ?? /plat/.test(text), open: true, talking: !!how.talking, heard: text ? { text, result: text.split(" ").map((word) => ({ word, conf: how.conf ?? 1 })) } : null });
        for (let i = 0; i < 300 && said.length === n; i++) await new Promise((r) => setTimeout(r, i < 20 ? 0 : 5));
        return said.slice(n).flat().map((p) => p.text).join(" ");
      }, m, app, did);
    } finally {
      m.link.close();
      await reader.cancel().catch(() => {});
    }
  });
}

Deno.test("a conversation: what follows a question, a yes, a no, silence", async () => {
  await talk(async (hear, m, app, did) => {
    assertEquals(await hear("", { name: true }), "Oui ?");
    assertMatch(await hear("ce plat la suite"), /^Dans .*(, ce sera | : )/);
    const first = m.state().heard!.answer;
    // Without its name: what follows from the answer.
    assert((await hear("et après")) !== first && m.state().heard!.ask === "next");
    assertMatch(await hear("ce plat mon xp en zones"), /Zones/);
    assertMatch(await hear("et en palourdes"), /Palourdes/);
    assertEquals(m.state().heard!.ask, "xp");
    assertMatch(await hear("ce plat quelle arme je prends"), /^Prends /);
    assertMatch(await hear("autre chose"), /Prends /);
    // Not for it: no name, and nothing it was waiting for.
    assertEquals(await hear("on mange quoi hier soir", { name: false }), "");
    assertEquals(await hear("oui"), "");
    assertEquals(await hear("ce plat bidule chouette du truc"), ""); // it does not begin as a question does
    assertMatch(await hear("ce plat est-ce que bidule chouette du truc"), /pas compris|pas saisi|pas sûr|échappé/);
    assertEquals(m.state().missed.length, 1);
    // A break, then back.
    assertMatch(await hear("ce plat une pause de dix minutes"), /10 minutes/);
    assert(m.state().pauseUntil);
    assertMatch(await hear("ce plat je suis là"), /Te revoilà/);
    assertEquals(m.state().pauseUntil, null);
    // Kept for later.
    await hear("ce plat note ce match");
    const last = app.repo.allMatches({ accountId: app.accountId! }).sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0], kept = app.repo.reviewsOf(app.accountId!, last.key.split("_")[0]);
    assert([...kept, ...app.repo.db.prepare("SELECT match_key AS key, reason FROM reviews").all() as { key: string; reason: string }[]].some((r) => r.key === last.key && r.reason === "asked"));
    // SPLATS driven: a page, a search and the first thing found, a bit lower.
    await hear("ce plat ouvre mes sessions");
    assert(did.includes("open sessions"));
    assertMatch(await hear("ce plat cherche manta maria"), /Manta Maria/);
    assertMatch(await hear("ouvre le premier"), /Manta Maria/);
    await hear("ce plat descends");
    assert(["search", "pick", "down"].every((x) => did.includes(x)), did.join());
    // Said again, louder.
    const before = await hear("ce plat mon rang");
    assertEquals(await hear("ce plat répète"), before);
    await hear("ce plat plus fort");
    assertEquals(app.settings().voice.volume, 100);
    // Over its own voice, only its name or "stop".
    assertEquals(await hear("silence", { talking: true, name: false }), "");
    assert(did.includes("stop") && !m.hushed());
    assertEquals(await hear("la suite", { talking: true, name: false }), "");
    // Silence until the end of the session.
    assertMatch(await hear("ce plat silence"), /je me tais/);
    assert(m.hushed());
    await hear("ce plat tu peux parler");
    assert(!m.hushed() && app.settings().voice.on);
    // No more listening: said, then closed.
    await hear("ce plat arrête d'écouter");
    assert(did.includes("pause 1") && m.state().paused);
    assertEquals((await Deno.readTextFile(join(app.paths.run, "micro"))).trim(), "2");
    m.sleep(false);
    assertEquals((await Deno.readTextFile(join(app.paths.run, "micro"))).trim(), "1");
    assert(did.filter((x) => x.startsWith("open ")).length > 8);
  });
});

Deno.test("a question of its own: yes starts the break, no does not", async () => {
  await talk(async (hear, m) => {
    m.link.take("state", { mic: "on", paused: false, call: false, live: false });
    assertMatch(m.offerBreak().map((p) => p.text).join(), /5 minutes \?$/);
    assertMatch(await hear("non merci"), /^\p{L}.{2,}/u);
    assertEquals(m.state().pauseUntil, null);
    m.offerBreak();
    assertMatch(await hear("vas-y"), /5 minutes/);
    assert(m.state().pauseUntil);
    assertEquals(m.offerBreak(), []); // one is running
  });
});

Deno.test("the program's orders and news", async () => {
  const seen: string[] = [], states: MicroState[] = [], link = new MicroLink({ state: (s) => states.push(s), flip: (p) => seen.push(`flip ${p}`), heard: (h) => seen.push(`${h.name} ${h.text} ${h.words.length}`) });
  link.configure({ model: "fr-0.22", device: "", mask: 3, key: 9, wake: ["ce plat", "plat"], stops: ["stop"], loose: ["cherche"], always: true }, ["la suite", "a|b\tc"]);
  assertEquals(link.state().linked, false);
  const reader = link.stream().body!.getReader(), read = async () => new TextDecoder().decode((await reader.read()).value);
  assertEquals(await read(), ": hello\n\n");
  assertEquals(await read(), "data: set\tfr-0.22\t\t3\t9\t|ce plat|plat|\t|stop|\t|cherche|\t1\n\n");
  assertEquals(await read(), "data: phrases\tla suite|a b c\n\n"); // nothing in a sentence can end the order early
  link.open(6000);
  assertEquals(await read(), "data: open\t6000\n\n");
  link.open(9000, true); // the microphone of the search: whatever is said
  assertEquals(await read(), "data: open\t9000\tfree\n\n");
  link.take("hello", { devices: [{ id: "a", name: "Casque" }, { id: 3 }, null] });
  link.take("state", { mic: "denied", code: "80070005", paused: false, call: true, live: false });
  assertEquals([link.state().devices, link.state().mic, link.state().code, link.state().call], [[{ id: "a", name: "Casque" }], "denied", "80070005", true]);
  link.take("state", { mic: "<b>", code: "x" });
  assertEquals([link.state().mic, link.state().code], ["error", null]);
  link.take("flip", { paused: true });
  link.take("heard", { name: true, heard: { text: "la suite", result: [{ word: "la", conf: 1 }, { word: "suite", conf: 0.9 }] } });
  link.take("heard", { name: true, heard: "nonsense" });
  assertEquals(seen, ["flip true", "true la suite 2", "true  0"]);
  assert(states.at(0)?.linked);
  link.close();
  assertEquals([link.state().linked, link.state().mic], [false, "off"]);
  await reader.cancel();
});

Deno.test("SPLATS stops for its update even with a window that listens to the voice and the program that hears", async () => {
  const dir = await Deno.makeTempDir(), app = await createApp({ demo: true, dataDir: dir, startTimers: false }), server = await startServer({ app, basePort: 47860 });
  try {
    const open = await Promise.all(["voice/live", "micro/live"].map((x) => fetch(`http://127.0.0.1:${server.port}/api/${x}`, { headers: { "x-splats": "1" } })));
    const ends = open.map(async (r) => {
      for await (const _ of r.body!) { /* until it is closed */ }
    });
    assertEquals([open.map((r) => r.status), app.micro.link.state().linked], [[200, 200], true]);
    const t = Date.now();
    await server.close();
    await Promise.all(ends);
    assert(Date.now() - t < 2000, `${Date.now() - t} ms`);
    assertEquals(app.micro.link.state().linked, false);
  } finally {
    app.close();
    await Deno.remove(dir, { recursive: true });
  }
});

/** A small zip, stored. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const te = new TextEncoder(), out: number[] = [], dir: number[] = [], u16 = (n: number) => [n & 255, n >> 8], u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
  for (const [name, text] of Object.entries(files)) {
    const n = te.encode(name), b = te.encode(text), at = out.length;
    out.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(b.length), ...u32(b.length), ...u16(n.length), ...u16(0), ...n, ...b);
    dir.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(b.length), ...u32(b.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...n);
  }
  const at = out.length, n = Object.keys(files).length;
  return new Uint8Array([...out, ...dir, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(n), ...u16(n), ...u32(dir.length), ...u32(at), ...u16(0)]);
}

Deno.test("installed on demand: to be written to, then to listen; checked, changed with the language, taken away", async () => {
  const root = await Deno.makeTempDir(), dir = join(root, "micro"), log = createLogger(root), exe = new TextEncoder().encode("exe"), save = { vosk: { ...VOSK }, fr: { ...MODELS.fr }, en: { ...MODELS.en } };
  const files: Record<string, Uint8Array<ArrayBuffer>> = { vosk: zip({ "vosk-win64/libvosk.dll": "v", "vosk-win64/libvosk.lib": "no", "vosk-win64/libwinpthread-1.dll": "p" }), fr: zip({ "m-fr/conf/model.conf": "fr", "m-fr/README": "r" }), en: zip({ "m-en/README": "en" }), voice: zip({ "voix/main.ts": "1", "voix/lang/fr.json": "{}" }), voice2: zip({ "voix/main.ts": "2" }) };
  const urls: string[] = [], freed: number[] = [], get = ((u: string) => {
    urls.push(u.replace(/^.*\//, ""));
    return Promise.resolve(new Response(u.endsWith(".exe") ? exe : u.endsWith("voix.zip") ? files.voice : u.includes("vosk-api") ? files.vosk : u.includes("fr-0.22") ? files.fr : files.en));
  }) as unknown as typeof fetch;
  try {
    for (const [k, item] of [["vosk", VOSK], ["fr", MODELS.fr], ["en", MODELS.en]] as const) Object.assign(item, { size: files[k].length, sha256: await sha256(files[k]) });
    const program = { sha256: await sha256(exe), size: exe.length, voice: { sha256: await sha256(files.voice), size: files.voice.length } }, free = () => (freed.push(1), Promise.resolve());
    const p = new Pack(dir, log, get, program), has = (f: string) => Deno.stat(join(dir, f)).then(() => true, () => false);
    assertEquals(p.state("fr-FR"), { brain: false, model: null, ready: false, old: false, progress: null, error: null });
    // Only what understands and answers: one small file, nothing that listens.
    assertEquals(await p.install("fr-FR", free, "text"), true);
    assertEquals([p.state("fr-FR").brain, p.state("fr-FR").ready, urls, await has("SPLATS-micro.exe")], [true, false, ["SPLATS-voix.zip"], false]);
    assertEquals(await Deno.readTextFile(join(p.voiceDir, "main.ts")), "1");
    // Then the microphone: only what is missing.
    assertEquals(await p.install("fr-FR", free), true);
    assertEquals([p.state("fr-FR").ready, urls.length, freed.length], [true, 4, 4]);
    assertEquals([await has("SPLATS-micro.exe"), await has("libvosk.dll"), await has("libvosk.lib"), await Deno.readTextFile(join(dir, "fr-0.22", "conf", "model.conf"))], [true, true, false, "fr"]);
    // Known again at the next start; another language only brings its own file, and the old one goes.
    const q = new Pack(dir, log, get, program);
    assertEquals([q.state("fr-FR").ready, q.state("en-US").ready], [true, false]);
    await q.install("en-US", free);
    assertEquals([urls.length, q.state("en-US").ready, await has("en-us-0.15"), await has("fr-0.22")], [5, true, true, false]);
    // A new version of SPLATS brings its own files, and only them.
    const newer = { ...program, voice: { sha256: await sha256(files.voice2), size: files.voice2.length } }, next = new Pack(dir, log, get, newer);
    assertEquals([next.state("en-US").ready, next.state("en-US").old, next.state("fr-FR").old, next.current(), next.sizes("en-US").download], [false, true, false, false, 1]);
    const before = q.voiceDir;
    files.voice = files.voice2;
    await next.install("en-US", free);
    assertEquals([next.current(), urls.length, await Deno.readTextFile(join(next.voiceDir, "main.ts")), await Deno.stat(before).then(() => true, () => false)], [true, 6, "2", false]);
    // Not the right file: nothing is installed.
    Object.assign(MODELS.fr, { sha256: "0".repeat(64) });
    assertEquals([await next.install("fr-FR", free), next.state("fr-FR").error, await has("fr-0.22"), await has("en-us-0.15")], [false, "bad_hash", false, true]);
    // Without its ears: what answers in writing stays.
    await next.removeVoice(free);
    assertEquals([next.state("en-US").brain, next.state("en-US").model, await has("SPLATS-micro.exe"), await has("en-us-0.15"), [...Deno.readDirSync(dir)].length], [true, null, false, false, 2]);
    await next.remove(free);
    assertEquals([await has("."), next.state("en-US").brain], [false, false]);
    assertEquals(await new Pack(dir, log, get, null).install("fr-FR", free), false); // not the packaged app
  } finally {
    Object.assign(VOSK, save.vosk);
    Object.assign(MODELS.fr, save.fr);
    Object.assign(MODELS.en, save.en);
    await Deno.remove(root, { recursive: true });
  }
});

Deno.test("its settings: off by default, nothing odd kept", () => {
  assertEquals(cleanMicro({}), MICRO_DEFAULT);
  assertEquals([MICRO_DEFAULT.on, MICRO_DEFAULT.text], [false, false]);
  assertEquals(cleanMicro({ text: true, coach: 7 }), { ...MICRO_DEFAULT, text: true });
  assertEquals(cleanMicro({ coach: 0 }).coach, 0);
  assertEquals(cleanMicro({ on: true, device: "a\tb", name: "bob", key: 99, call: "no", live: false }), { ...MICRO_DEFAULT, on: true, live: false });
  assertEquals(cleanMicro({ name: "coach", key: 9, device: "{0.0.1}" }), { ...MICRO_DEFAULT, name: "coach", key: 9, device: "{0.0.1}" });
});
