// Talking to SPLATS (1.9.1): what is understood, what is answered, how a conversation goes, and what is downloaded.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type App, createApp } from "../app/app.ts";
import { answer, spell } from "../app/micro/answers.ts";
import { SPEECH, tell } from "../app/micro/langs.ts";
import { type MicroState, MicroLink } from "../app/micro/link.ts";
import { MODELS, Pack, VOSK } from "../app/micro/pack.ts";
import { cleanMicro, Micro, MICRO_DEFAULT } from "../app/micro/service.ts";
import { cut, list, phrases, sentences, shortNames, spoken, understand, Understanding, wakeWords, ways } from "../app/micro/understand.ts";
import { type AppLang, UI_LANGS, type UiLang } from "../app/lang.ts";
import { createLogger } from "../app/log.ts";
import { startServer } from "../app/server/server.ts";
import { sha256 } from "../app/update/updater.ts";
import type { Part } from "../app/coach/voice.ts";
import { join } from "node:path";

const assertMatch = (s: string, r: RegExp) => assert(r.test(s), `${s} ≠ ${r}`);
const FR = SPEECH.fr, MAPS = [{ id: "g", name: "Gare Aiguillat" }, { id: "s", name: "Sources Sauret" }, { id: "m", name: "Manta Maria" }], GUNS = [{ id: "w", name: "Calibre 2000" }, { id: "r", name: "Rouleau" }];
const words = (text: string, conf = 1) => ({ text, words: text.split(" ").map((word) => ({ word, conf })) });
const french = () => {
  const said = sentences(FR, MAPS, GUNS);
  return { said, names: wakeWords(FR, "splats"), u: new Understanding(FR, said) };
};

Deno.test("the sentences: what may be left out, and one of several words", () => {
  assertEquals(ways("(c'est quoi) la suite"), ["la suite", "c'est quoi la suite"]);
  assertEquals(ways("je gagne (ici|sur ces maps)"), ["je gagne ici", "je gagne sur ces maps"]);
  assertEquals(spoken("Calibre 3000 Déco"), "calibre déco");
  // Each map: its whole name, and the words that no other one has.
  const n = shortNames([...MAPS, { id: "x", name: "Gare du Nord" }]);
  assertEquals(n.get("g"), ["gare aiguillat", "aiguillat"]);
  assertEquals(n.get("s"), ["sources sauret", "sources", "sauret"]);
  // A name with a figure is said with it; without it, only when that is enough to tell which one.
  const f = shortNames([{ id: "2", name: "Calibre 2000" }, { id: "3", name: "Calibre 3000" }, { id: "k", name: "Double Kelvin 525" }], new Set(), { "2000": "deux mille", "3000": "trois mille" });
  assertEquals([f.get("2"), f.get("3"), f.get("k")], [["calibre deux mille", "deux mille"], ["calibre trois mille", "trois mille"], ["double kelvin", "double", "kelvin"]]);
  assertEquals(french().u.find("je vaux quoi avec calibre deux mille")?.said, { ask: "with", slots: { weapon: "w" }, text: "je vaux quoi avec calibre deux mille" });
  const said = french().said;
  assertEquals(said.find((x) => x.text === "je vaux quoi sur sources")?.slots, { map: "s" });
  assertEquals(said.find((x) => x.text === "une pause de dix minutes")?.slots, { n: 10 });
  assert(!said.some((x) => /[{}()|]/.test(x.text)));
});

Deno.test("what Vosk is given: every pair of words that follow each other, not every sentence", () => {
  const { said, names } = french(), p = phrases(FR, "splats", said), pairs = (l: string[]) => new Set(l.flatMap((x) => ["<", ...x.split(" "), ">"].map((w, i, a) => `${a[i - 1] ?? ""} ${w}`).slice(1)));
  const have = pairs(p);
  for (const x of said) for (const pair of pairs([x.text, `${names[0]} ${x.text}`])) assert(have.has(pair), pair);
  assert(p.length < said.length * names.length / 15, `${p.length} of ${said.length} × ${names.length}`);
  assert(p.includes("[unk]"));
});

Deno.test("understood: its name first, last, or not at all; a name lost in ordinary talk is not a call", () => {
  const { u, names } = french(), ask = (text: string, conf = 1) => understand(u, names, words(text, conf));
  assertEquals(ask("ce plat c'est quoi la suite").said?.ask, "next");
  assertEquals(ask("plates euh quelle arme je prends s'il te plaît").said?.ask, "weapon");
  assertEquals(ask("la suite ce plat").said?.ask, "next");
  assertEquals(ask("ce plat on en est où dans le set").said?.ask, "set"); // and not "session"
  assertEquals(ask("ce plat mon xp en palourdes").said, { ask: "xp", slots: { rule: "clams" }, text: "mon xp en palourdes" });
  assertEquals(ask("coach la suite").nameConf, null); // it is called Splats here
  // Its name again, inside the question.
  const en = SPEECH.en, l = sentences(en, [], []), hear = (t: string) => understand(new Understanding(en, l), wakeWords(en, "splats"), words(t)).said;
  assertEquals([hear("hey splat when is splat zones on")?.ask, hear("splat when is splat zones on")?.slots.rule], ["when", "zones"]);
  // Ordinary talk: the name in the middle of other words.
  assertEquals(ask("les as ce plates sont dans le plat chut").said, null);
  assertEquals(ask("je prends je plat match", 0.6).said, null);
  assertEquals(ask("alors tu sais bon on joue ce plat quelle arme je prends").said?.ask, "weapon"); // but word for word, it is one
  // Called, and nothing it knows.
  const lost = ask("ce plat rouleau pont hier");
  assertEquals([lost.said, lost.missed], [null, true]);
  assertEquals(ask("ce plat rouleau pont hier", 0.5).missed, false);
});

Deno.test("one or several sound alike: the same word", () => {
  const { u } = french();
  for (const x of ["c'est quoi la prochaine map", "c'est quoi la prochaines map", "les prochaine maps"]) assertEquals([u.find(x)?.said.ask, u.find(x)!.score > 0.95], ["next", true], x);
  assertEquals(u.find("un autre")?.said.ask, "more");
  assertEquals(u.find("est-ce que je devrais arrêter")?.said.ask, "continue");
});

Deno.test("Japanese and Chinese: compared letter by letter, wherever Vosk puts the spaces", () => {
  assertEquals(cut("次 の マップ"), cut("次のマップ"));
  assertEquals(cut("the next maps"), ["the", "next", "maps"]);
  assertEquals(cut("tu sers les maps", /[sxtd]$/), ["tu", "ser", "les", "map"]);
});

Deno.test("every language can say and be asked the same things", () => {
  const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
  for (const lang of UI_LANGS) {
    const l = SPEECH[lang];
    assertEquals(Object.keys(l.ask), Object.keys(FR.ask), lang);
    assertEquals(Object.keys(l.say), Object.keys(FR.say), lang);
    for (const k of ["rules", "pages", "numbers", "names"] as const) assertEquals(Object.keys(l[k]), Object.keys(FR[k]), `${lang} ${k}`);
    for (const [k, v] of Object.entries(l.say)) for (const way of v.split(" // ")) assert(way.trim() && holes(FR.say[k]).includes(holes(way)), `${lang} ${k}: ${way}`);
    for (const [k, v] of Object.entries(l.ask)) {
      const all = list(v).flatMap(ways);
      assert(all.length && all.every((x) => x && !/[()|?!,.]/.test(x)), `${lang} ${k}`);
      if (["map", "with", "open", "and", "when"].includes(k)) assertMatch(v, /\{\w+\}/);
    }
    // Each sentence is understood as what it is.
    const said = sentences(l, MAPS, GUNS), u = new Understanding(l, said), first = new Map(said.map((x) => [x.text, x.ask]).reverse() as [string, string][]);
    for (const x of said) if (first.get(x.text) === x.ask) assertEquals(u.find(x.text)?.said.ask, x.ask, `${lang}: ${x.text}`);
  }
});

Deno.test("one or several: as the language says it", () => {
  const all = (lang: AppLang, text: string, l: number[]) => l.map((n) => tell(lang, text, { n })).join(", ");
  assertEquals(all("fr-FR", "{n} {n#mort|morts}", [0, 1, 2]), "0 mort, 1 mort, 2 morts");
  assertEquals(all("en-US", "{n} {n#death|deaths}", [0, 1, 2]), "0 deaths, 1 death, 2 deaths");
  assertEquals(all("ru-RU", "{n} {n#победа|победы|побед}", [1, 3, 5, 11, 21, 22]), "1 победа, 3 победы, 5 побед, 11 побед, 21 победа, 22 победы");
  assertEquals(tell("fr-FR", "{n#C'est|Ce sont} {n} {n#point|points}", { n: "1" }), "C'est 1 point"); // a figure already written out
  // Each language has all its forms, everywhere.
  for (const lang of UI_LANGS) {
    const forms = { ru: 3, ja: 0, ko: 0, "zh-CN": 0, "zh-TW": 0 }[lang as string] ?? 2;
    for (const [k, v] of Object.entries(SPEECH[lang].say)) for (const [, name, f] of (v as string).matchAll(/\{(\w+)#([^}]*)\}/g)) assert(f.split("|").length === forms && v.includes(`{${name}}`), `${lang} ${k}: ${v}`);
  }
});

Deno.test("how long: said in full, at least a minute", () => {
  const f = (min: number) => spell("fr-FR", min * 60_000).replace(/\s/g, " ");
  assertEquals([0, 1, 60, 89, 90, 119, 122, 200].map(f), ["1 minute", "1 minute", "60 minutes", "89 minutes", "1 heure et 30 minutes", "2 heures", "2 heures", "3 heures et 20 minutes"]);
});

async function withApp(fn: (app: App, now: Date) => Promise<void>) {
  const dir = await Deno.makeTempDir(), app = await createApp({ demo: true, dataDir: dir, startTimers: false });
  try {
    await app.sync!.syncNow();
    await app.schedules.refresh();
    const end = Math.max(...app.repo.allMatches({ accountId: app.accountId! }).map((r) => Date.parse(r.playedAt)));
    await fn(app, new Date(end + 6 * 60_000));
  } finally {
    app.close();
    await Deno.remove(dir, { recursive: true });
  }
}

Deno.test("every question has its answer, in every language, during a session and after it", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!, rows = app.repo.allMatches({ accountId: id });
    const LANGS: Record<UiLang, AppLang> = { fr: "fr-FR", en: "en-US", es: "es-ES", de: "de-DE", it: "it-IT", nl: "nl-NL", ru: "ru-RU", ja: "ja-JP", ko: "ko-KR", "zh-CN": "zh-CN", "zh-TW": "zh-TW" };
    for (const lang of UI_LANGS) {
      await app.saveSettings({ lang: LANGS[lang] });
      for (const at of [now, new Date(now.getTime() + 5 * 3600_000)]) {
        for (const ask of Object.keys(FR.ask)) {
          const slots = ask === "map" ? { map: rows[5].stageId } : ask === "with" ? { weapon: rows[0].weaponId } : ask === "open" ? { page: "last" } : {};
          const r = await answer({ ask, slots, text: "" }, { app, id, now: at, pick: (_, n) => n - 1, l: SPEECH[lang], nth: 0, paused: false }), text = r.parts.map((p) => p.text).join(" ");
          if (["yes", "no", "more", "after", "repeat", "hush"].includes(ask)) continue;
          assert(text.length > 1 && !/undefined|null|NaN|[{}]/.test(text), `${lang} ${ask}: ${text}`);
          assert(ask === "help" || text !== SPEECH[lang].say.missed.split(" // ").pop(), `${ask} is not answered`);
        }
      }
    }
  });
});

/** The conversation, with a program that is always there and hears what the test says. */
async function talk(fn: (hear: (text: string, how?: { name?: boolean; talking?: boolean; conf?: number }) => Promise<string>, m: Micro, app: App, did: string[]) => Promise<void>) {
  await withApp(async (app, now) => {
    const said: Part[][] = [], did: string[] = [], ready = Object.assign(Object.create(Pack.prototype), { available: () => true, state: () => ({ model: "fr-0.22", ready: true, progress: null, error: null }), sizes: () => ({ download: 0, disk: 0 }) }) as Pack;
    await app.saveSettings({ lang: "fr-FR" });
    const m = new Micro(app, { say: (p) => said.push(p), stop: () => did.push("stop"), open: (p) => (did.push(`open ${p}`), true), pick: () => 0, pack: ready, now: () => now });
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
    await app.saveSettings({ micro: { ...MICRO_DEFAULT, on: true } });
    try {
      await fn(async (text, how = {}) => {
        const n = said.length;
        m.link.take("heard", { name: how.name ?? /plat/.test(text), open: true, talking: !!how.talking, heard: text ? { text, result: text.split(" ").map((word) => ({ word, conf: how.conf ?? 1 })) } : null });
        for (let i = 0; i < 60 && said.length === n; i++) await new Promise((r) => setTimeout(r, i < 20 ? 0 : 5));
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
    assertMatch(await hear("ce plat la suite"), /^Dans .*, ce sera /);
    const first = m.state().heard!.answer;
    // Without its name: what follows from the answer.
    assert((await hear("et après")) !== first && m.state().heard!.ask === "next");
    assertMatch(await hear("ce plat mon xp en zones"), /Défense de zone/);
    assertMatch(await hear("et en palourdes"), /Pluie de palourdes/);
    assertEquals(m.state().heard!.ask, "xp");
    assertMatch(await hear("ce plat quelle arme je prends"), /^Prends /);
    assertMatch(await hear("autre chose"), /Prends /);
    // Not for it: no name, and nothing it was waiting for.
    assertEquals(await hear("on mange quoi hier soir", { name: false }), "");
    assertEquals(await hear("oui"), "");
    assertEquals(await hear("ce plat pont rouleau hier"), "Pardon, je n'ai pas compris. Tu peux le redire ?");
    // A break, then back.
    assertMatch(await hear("ce plat une pause de dix minutes"), /10 minutes/);
    assert(m.state().pauseUntil);
    assertMatch(await hear("ce plat je suis là"), /Te revoilà/);
    assertEquals(m.state().pauseUntil, null);
    // Kept for later.
    await hear("ce plat note ce match");
    const last = app.repo.allMatches({ accountId: app.accountId! }).sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0], kept = app.repo.reviewsOf(app.accountId!, last.key.split("_")[0]);
    assert([...kept, ...app.repo.db.prepare("SELECT match_key AS key, reason FROM reviews").all() as { key: string; reason: string }[]].some((r) => r.key === last.key && r.reason === "asked"));
    // The page asked for, on the PC's window.
    await hear("ce plat ouvre mes sessions");
    assert(did.includes("open sessions"));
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
    assertEquals(m.offerBreak().map((p) => p.text), ["Je te préviens dans 5 minutes ?"]);
    assertEquals(await hear("non merci"), "Comme tu veux.");
    assertEquals(m.state().pauseUntil, null);
    m.offerBreak();
    assertMatch(await hear("vas-y"), /5 minutes/);
    assert(m.state().pauseUntil);
    assertEquals(m.offerBreak(), []); // one is running
  });
});

Deno.test("the program's orders and news", async () => {
  const seen: string[] = [], states: MicroState[] = [], link = new MicroLink({ state: (s) => states.push(s), flip: (p) => seen.push(`flip ${p}`), heard: (h) => seen.push(`${h.name} ${h.text} ${h.words.length}`) });
  link.configure({ model: "fr-0.22", device: "", mask: 3, key: 9, wake: ["ce plat", "plat"], stops: ["stop"] }, ["la suite", "a|b\tc"]);
  assertEquals(link.state().linked, false);
  const reader = link.stream().body!.getReader(), read = async () => new TextDecoder().decode((await reader.read()).value);
  assertEquals(await read(), ": hello\n\n");
  assertEquals(await read(), "data: set\tfr-0.22\t\t3\t9\t|ce plat|plat|\t|stop|\n\n");
  assertEquals(await read(), "data: phrases\tla suite|a b c\n\n"); // nothing in a sentence can end the order early
  link.open(6000);
  assertEquals(await read(), "data: open\t6000\n\n");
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

Deno.test("installed on demand: checked, changed with the language, taken away; a wrong file is thrown away", async () => {
  const root = await Deno.makeTempDir(), dir = join(root, "micro"), log = createLogger(root), exe = new TextEncoder().encode("exe"), save = { vosk: { ...VOSK }, fr: { ...MODELS.fr }, en: { ...MODELS.en } };
  const files: Record<string, Uint8Array<ArrayBuffer>> = { vosk: zip({ "vosk-win64/libvosk.dll": "v", "vosk-win64/libvosk.lib": "no", "vosk-win64/libwinpthread-1.dll": "p" }), fr: zip({ "m-fr/conf/model.conf": "fr", "m-fr/README": "r" }), en: zip({ "m-en/README": "en" }) };
  const urls: string[] = [], freed: number[] = [], get = ((u: string) => {
    urls.push(u);
    return Promise.resolve(new Response(u.endsWith(".exe") ? exe : u.includes("vosk-api") ? files.vosk : u.includes("fr-0.22") ? files.fr : files.en));
  }) as unknown as typeof fetch;
  try {
    for (const [k, item] of [["vosk", VOSK], ["fr", MODELS.fr], ["en", MODELS.en]] as const) Object.assign(item, { size: files[k].length, sha256: await sha256(files[k]) });
    const program = { sha256: await sha256(exe), size: exe.length }, free = () => (freed.push(1), Promise.resolve());
    const p = new Pack(dir, log, get, program);
    assertEquals(p.state("fr-FR"), { model: null, ready: false, old: false, progress: null, error: null });
    assertEquals(await p.install("fr-FR", free), true);
    assertEquals([p.state("fr-FR").ready, urls.length, freed.length], [true, 3, 3]);
    assertMatch(urls[0], /splats-releases\/releases\/download\/v[\d.]+\/SPLATS-micro\.exe$/);
    const has = (f: string) => Deno.stat(join(dir, f)).then(() => true, () => false);
    assertEquals([await has("SPLATS-micro.exe"), await has("libvosk.dll"), await has("libvosk.lib"), await Deno.readTextFile(join(dir, "fr-0.22", "conf", "model.conf"))], [true, true, false, "fr"]);
    // Known again at the next start; another language only brings its own file, and the old one goes.
    const q = new Pack(dir, log, get, program);
    assertEquals([q.state("fr-FR").ready, q.state("en-US").ready], [true, false]);
    await q.install("en-US", free);
    assertEquals([urls.length, q.state("en-US").ready, await has("en-us-0.15"), await has("fr-0.22")], [4, true, true, false]);
    // A new version of SPLATS brings a new program.
    const next = new Pack(dir, log, get, { ...program, sha256: "0".repeat(64) });
    assertEquals([next.state("en-US").ready, next.state("en-US").old, next.state("fr-FR").old, next.sizes("en-US").download], [false, true, false, 1]);
    // Not the right file: nothing is installed.
    Object.assign(MODELS.fr, { sha256: "0".repeat(64) });
    assertEquals([await q.install("fr-FR", free), q.state("fr-FR").error, await has("fr-0.22"), await has("en-us-0.15")], [false, "bad_hash", false, true]);
    await q.remove(free);
    assertEquals([await has("."), q.state("en-US").model], [false, null]);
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
  assertEquals(MICRO_DEFAULT.on, false);
  assertEquals(cleanMicro({ on: true, device: "a\tb", name: "bob", key: 99, call: "no", live: false }), { ...MICRO_DEFAULT, on: true, live: false });
  assertEquals(cleanMicro({ name: "coach", key: 9, device: "{0.0.1}" }), { ...MICRO_DEFAULT, name: "coach", key: 9, device: "{0.0.1}" });
});
