// SPLATS's assistant (1.9.2): what is understood, in every language of the app, and that its figures are those of the pages.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { type App, createApp } from "../app/app.ts";
import { type AppLang, UI_LANGS, type UiLang } from "../app/lang.ts";
import { startServer } from "../app/server/server.ts";
import type { WindowOrder } from "../app/micro/brain.ts";
import { goalsOf } from "../app/analyze/analysis_api.ts";
import { recurring } from "../app/analyze/matchups.ts";
import { ACCESS_DEFAULT, cleanAccess } from "../app/coach/access.ts";
import { achPayload } from "../app/coach/achievements.ts";
import { Localizer } from "../app/lexicon/localize.ts";
import { notesKey } from "../voice/coach.ts";
import { alike } from "../voice/alike.ts";
import { Aloud } from "../voice/aloud.ts";
import { spell } from "../voice/answers.ts";
import { Conversation, gap } from "../voice/conversation.ts";
import { callings, isForIt } from "../voice/ear.ts";
import { Figures } from "../voice/figures.ts";
import { figureOf, fromEnglish, SPEECH, speechOf, tell } from "../voice/langs.ts";
import { type Meant, Mind } from "../voice/mind.ts";
import { Pages, TOUR } from "../voice/pages.ts";
import { phrases } from "../voice/phrases.ts";
import { between, cut, list, type Named, sentences, shortNames, simple, type Speech, spoken, Understanding, units, wakeWords, ways } from "../voice/understand.ts";
import { dict } from "../app/i18n_server.ts";
import { fileURLToPath } from "node:url";

const assertMatch = (s: string, r: RegExp) => assert(r.test(s), `${s} ≠ ${r}`);
const LANGS: Record<UiLang, AppLang> = { fr: "fr-FR", en: "en-US", es: "es-ES", de: "de-DE", it: "it-IT", nl: "nl-NL", ru: "ru-RU", ja: "ja-JP", ko: "ko-KR", "zh-CN": "zh-CN", "zh-TW": "zh-TW" };
const FR = SPEECH.fr, MAPS = [{ id: "g", name: "Gare Aiguillat" }, { id: "s", name: "Sources Sauret" }, { id: "m", name: "Manta Maria" }], GUNS = [{ id: "w", name: "Calibre 2000" }, { id: "r", name: "Rouleau" }];
const words = (text: string, conf = 1) => ({ text, words: text.split(" ").map((word) => ({ word, conf })) });
const mindOf = (lang: AppLang, maps: Named[] = MAPS, weapons: Named[] = GUNS) => new Mind(speechOf(lang), { maps, weapons }, lang);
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
  const f = shortNames([{ id: "2", name: "Calibre 2000" }, { id: "3", name: "Calibre 3000" }, { id: "k", name: "Double Kelvin 525" }], new Set(), { figures: { "2000": "deux mille", "3000": "trois mille" } });
  assertEquals([f.get("2"), f.get("3"), f.get("k")], [["calibre deux mille", "deux mille"], ["calibre trois mille", "trois mille"], ["double kelvin", "double", "kelvin"]]);
  // What players call them; two letters are a word in Korean.
  assertEquals(shortNames([{ id: "m", name: "マテガイ放水路" }], new Set(), { nick: { "マテガイ放水路": "マテガイ" } }).get("m"), ["マテガイ放水路", "マテガイ"]);
  assertEquals(shortNames([{ id: "d", name: "대치 시장" }]).get("d"), ["대치 시장", "대치", "시장"]);
  assertEquals(french().u.find("je vaux quoi avec calibre deux mille")?.said, { ask: "with", slots: { weapon: "w" }, text: "je vaux quoi avec calibre deux mille" });
  const said = french().said;
  assertEquals(said.find((x) => x.text === "je vaux quoi sur sources")?.slots, { map: "s" });
  assertEquals(said.find((x) => x.text === "une pause de dix minutes")?.slots, { n: 10 });
  assert(!said.some((x) => /[{}()|]/.test(x.text)));
});

Deno.test("what Vosk is given: the pairs of words that follow each other, not every sentence", () => {
  const { said, names } = french(), m = mindOf("fr-FR"), p = phrases(m.l, "splats", m.said, m.called), pairs = (l: string[]) => new Set(l.flatMap((x) => ["<", ...x.split(" "), ">"].map((w, i, a) => `${a[i - 1] ?? ""} ${w}`).slice(1)));
  const have = pairs(p);
  for (const x of said) for (const pair of pairs([x.text, `${names[0]} ${x.text}`])) assert(have.has(pair), pair);
  assert(p.length < 60_000 && p.includes("[unk]"), `${p.length}`);
  // Traditional Chinese: the names of the game too are given in the characters Vosk writes.
  const tw = mindOf("zh-TW", [{ id: "a", name: "煙管魚市場" }], []);
  assert(phrases(tw.l, "splats", tw.said, tw.called).some((x) => x.includes("烟管鱼市场")));
});

Deno.test("called by its name, first or last; its name lost in ordinary talk is not a call", () => {
  const { names } = french(), m = mindOf("fr-FR");
  const said = (text: string, conf = 1): string | null => {
    const [c] = callings(names, words(text, conf)), x = m.mean(c.rest);
    return c.named && isForIt(c, x?.score ?? 0, m.opens(c.rest)) === "yes" ? (x!.kind === "ask" ? x!.said.ask : x!.kind) : null;
  };
  assertEquals(said("ce plat c'est quoi la suite"), "next");
  assertEquals(said("plates euh quelle arme je prends s'il te plaît"), "weapon");
  assertEquals(said("la suite ce plat"), "next");
  assertEquals(said("ce plat on en est où dans le set"), "set"); // and not "session"
  assertEquals(said("alors tu sais bon on joue ce plat quelle arme je prends"), "weapon"); // word for word, it is one
  assertEquals(said("les as ce plates sont dans le plat chut"), null);
  assertEquals(said("je prends je plat match", 0.6), null);
  assertEquals(callings(names, words("coach la suite"))[0].named, false); // it is called Splats here
  // Called, and nothing it knows: it says so, when it was clearly heard and begins as a question does.
  const lost = (text: string, conf: number) => isForIt(callings(names, words(text, conf))[0], 0.2, m.opens(text.replace("ce plat ", "")));
  assertEquals([lost("ce plat est-ce que le pont est cassé", 0.95), lost("ce plat est-ce que le pont est cassé", 0.5), lost("ce plat pantalon pont hier", 1)], ["lost", "no", "no"]);
});

Deno.test("what sounds the same is the same; what only looks alike is not", () => {
  const { u } = french();
  for (const x of ["c'est quoi la prochaine map", "c'est quoi la prochaines map", "les prochaine maps"]) assertEquals([u.find(x)?.said.ask, u.find(x)!.score > 0.95], ["next", true], x);
  assertEquals(u.find("un autre")?.said.ask, "more");
  assertEquals(u.find("est-ce que je devrais arrêter")?.said.ask, "continue");
  assertEquals(u.find("c'est quoi la météo")?.said.ask, "weather"); // one letter away from "la méta"
  assertEquals(u.find("c'est quoi la méta")?.said.ask, "meta");
});

Deno.test("written without spaces: letter by letter, wherever Vosk puts them, in both kinds of Chinese", () => {
  assertEquals(cut("次 の マップ"), cut("次のマップ"));
  assertEquals(cut("the next maps"), ["the", "next", "maps"]);
  assertEquals(cut("tu sers les maps", [[/[sxtd]$/, ""]]), ["tu", "ser", "le", "map"]);
  assertEquals([simple("塔樓平均陣亡幾次"), units("勝率", [])], ["塔楼平均阵亡几次", ["胜", "率"]]);
  // The part of a sentence between two of its units, as it was written.
  assertEquals([between("cherche l'arène manta maria", 1), between("만타 마리아호 검색해 줘", 0, 6), between("搜索烟管鱼市场", 2)], ["l'arène manta maria", "만타 마리아호", "烟管鱼市场"]);
});

// ------------------------------------------------------------------ every language

const holes = (s: string) => [...new Set(s.match(/(?<=\{)\w+/g) ?? [])];
Deno.test("every language can say and be asked the same things", () => {
  const extra = /^(cls\.\w+\.with|f\.\w+\.class)$/; // where the words before it change a name
  for (const lang of UI_LANGS) {
    const l = SPEECH[lang] as Speech & Record<string, Record<string, string>>;
    assertEquals(Object.keys(l.ask).sort(), Object.keys(FR.ask).sort(), lang);
    assertEquals(Object.keys(l.say).filter((k) => !extra.test(k)).sort(), Object.keys(FR.say).sort(), lang);
    assertEquals(Object.keys(l.words!).sort(), Object.keys(FR.words!).sort(), `${lang} words`);
    for (const k of ["rules", "names", "terms", "classes", "modes", "ordinals", "offer", "settings", "themes", "examples", "big"]) for (const x of Object.keys((FR as unknown as typeof l)[k])) assert(k === "themes" || l[k][x]?.trim(), `${lang} ${k}.${x}`);
    for (const x of Object.keys(FR.pages)) assert(speechOf(LANGS[lang]).pages[x], `${lang} page ${x}`);
    // What it lacks is said in English, never a piece of a sentence of its own.
    for (const x of Object.keys(speechOf(LANGS[lang]).say)) assert(!extra.test(x) || x in l.say, `${lang} say ${x}`);
    for (const [k, v] of Object.entries(l.say)) {
      // "{where}" says by itself which weapon, and which map.
      const known = new Set([...holes(FR.say[k.replace(/\.(with|class)$/, "")] ?? ""), ...(k.startsWith("howto.") ? ["where"] : [])]);
      for (const way of v.split(" // ")) assert(way.trim() && holes(way).every((x) => known.has(x)), `${lang} ${k}: ${way}`);
    }
    for (const [k, v] of Object.entries(l.ask)) {
      const all = list(v).flatMap(ways);
      assert(all.length && all.every((x) => x && !/[()|?!,.]/.test(x)), `${lang} ${k}`);
      if (["map", "with", "open", "and", "when", "howto", "define", "ability"].includes(k)) assertMatch(v, /\{\w+\}/);
    }
    // Each sentence is understood as what it is.
    const said = sentences(l, MAPS.slice(0, 1), GUNS.slice(0, 1)), u = new Understanding(l, said), same = (l.same ?? []).map(([re, to]) => [new RegExp(re, "u"), to] as [RegExp, string]), heard = (s: string) => units(s, same).join(" "), first = new Map(said.map((x) => [heard(x.text), x.ask]).reverse() as [string, string][]);
    for (const x of said) if (first.get(heard(x.text)) === x.ask) assertEquals(u.find(x.text)?.said.ask, x.ask, `${lang}: ${x.text}`);
  }
});

Deno.test("the turns of phrase of each language are understood, whatever fills them", () => {
  let seed = 7;
  const one = <T>(a: T[]) => a[(seed = (seed * 1103515245 + 12345) & 0x7fffffff) % a.length], of = (o: Record<string, string> = {}) => Object.values(o).flatMap(list).flatMap(ways);
  for (const ui of UI_LANGS) {
    const l = speechOf(LANGS[ui]), m = mindOf(LANGS[ui]), missed: string[] = [];
    let n = 0;
    const put: Record<string, string[]> = { ...Object.fromEntries(Object.entries(l.lists ?? {}).map(([k, s]) => [k, s.split(" / ").map((x) => x.trim())])), map: m.called.map, weapon: m.called.weapon, rule: of(l.rules as Record<string, string>), page: of(l.pages), mode: of(l.modes), term: of(l.terms) };
    put.where = ["", ...["rule", "map", "weapon"].flatMap((k) => put[k].slice(0, 4).map((x) => l.say[`f.${k}`].replace("{v}", x).replace(/[、，«»]/g, "")))];
    for (const t of l.turns ?? []) {
      if (/\{(label|things)\}/.test(t)) continue;
      const q = one(ways(t)).replace(/\{(\w+)\}/g, (_, k) => one(put[k] ?? [""])).replace(/\s+/g, " ").trim();
      if (spoken(q).length < 4) continue;
      n++;
      if ((m.mean(q)?.score ?? 0) < 0.6) missed.push(q);
    }
    assert(n >= 30 && missed.length <= n * 0.13, `${ui}: ${missed.length} of ${n}: ${missed.join(" / ")}`);
  }
});

const short = (x: Meant | null): string => {
  if (!x) return "-";
  const f = "f" in x ? x.f : x.kind === "go" && "f" in x.order ? x.order.f : {}, by = Object.entries(f).map(([k, v]) => `${k}=${v}`).join(",");
  const what = x.kind === "ask" ? x.said.ask : x.kind === "figure" ? (x.frame.kind === "stat" ? `${x.frame.metric}${x.frame.agg ? `.${x.frame.agg}` : ""}${x.frame.least ? ` ≥ ${x.frame.least}` : ""}` : `${x.frame.order} ${x.frame.by}${x.frame.metric === "wr" ? "" : ` ${x.frame.metric}`}`) : x.kind === "go" ? `!${x.order.do}${"q" in x.order ? ` ${x.order.q}` : "name" in x.order ? ` ${x.order.name}` : "theme" in x.order ? ` ${x.order.theme}` : "what" in x.order ? ` ${x.order.what}` : "n" in x.order ? ` ${x.order.n}` : ""}` : x.kind;
  return `${what}${by ? ` [${by}]` : ""}`;
};
Deno.test("a free question: what is counted, on which matches; an order, and what it is about", () => {
  const all: [AppLang, [string, string][]][] = [
    ["fr-FR", [
      ["combien de morts je fais en moyenne en tour", "death.avg [rule=tower]"], ["mon taux de victoire avec le calibre deux mille cette semaine", "wr [weapon=w,when=week]"], ["mon record de kills sur manta maria", "kill.max [map=m]"],
      ["sur quelle map je meurs le plus en zones", "most map death [rule=zones]"], ["contre quelle arme je perds le plus en tour", "foe [rule=tower]"], ["mon taux de victoire contre les fusils", "wr [foe=class:charger]"], ["mon taux de victoire avec les rouleaux", "wr [weapon=class:roller]"],
      ["à quelle heure je joue le mieux", "best hour"], ["comment battre un fusil", "howto [foe=class:charger]"], ["c'est quoi mon x p en zones", "xp [rule=zones]"], ["la semaine dernière", "more [when=lastweek]"], ["mon match le plus long", "duration.max"],
      ["cherche manta maria", "!search manta maria"], ["clique sur performance", "!click performance"], ["mets le thème violet", "!theme purple"], ["mets un objectif de deux mille cinq cents en tour", "!goal 2500 [rule=tower]"], ["où est-ce que je change le thème", "!where le thème"], ["filtre en palourdes", "!filter [rule=clams]"],
      ["avec qui je perds", "worstmate"], ["avec quel mate je meurs le plus", "most mate death"], ["supprime mon objectif en tour", "!goal 0 [rule=tower]"], ["mets le mode concentration", "!set focus"], ["on fait quoi à trois contre quatre", "howto"], ["comment bien commencer un match", "howto"], ["mes trois pires maps", "worst map"],
      ["combien de matchs avec plus de huit kills en zones", "kill ≥ 9 [rule=zones]"], ["le calibre deux mille ou le rouleau", "wr [weapon=w]"], ["c'est quoi le bilan de la semaine", "session [when=week]"], ["quand est-ce que j'ai atteint mon record en tour", "peakwhen [rule=tower]"],
    ]],
    ["en-US", [["how many deaths do i average in tower control", "death.avg [rule=tower]"], ["my win rate against rollers", "wr [foe=class:roller]"], ["how do i beat a charger", "howto [foe=class:charger]"], ["search for manta maria", "!search manta maria"], ["turn off the notifications", "!set notify"]]],
    ["de-DE", [["wie viele tode habe ich im schnitt in turm", "death.avg [rule=tower]"], ["meine siegquote gegen roller", "wr [foe=class:roller]"], ["was mache ich gegen einen konzentrator", "howto [foe=class:charger]"], ["gegen welche waffe verliere ich am meisten", "worst foe"], ["schalte den fokusmodus ein", "!set focus"]]],
    ["es-ES", [["en qué mapa gano más", "best map"], ["mi récord de bajas en pintazonas", "kill.max [rule=zones]"], ["cómo gano a un cargatintas", "howto [foe=class:charger]"], ["busca manta maria", "!search manta maria"]]],
    ["it-IT", [["quante morti faccio in media in torre", "death.avg [rule=tower]"], ["contro quale arma perdo di più", "worst foe"], ["metti il tema viola", "!theme purple"]]],
    ["nl-NL", [["hoe laat speel ik het best", "best hour"], ["hoeveel doden heb ik gemiddeld in toren", "death.avg [rule=tower]"], ["zet het paarse thema aan", "!theme purple"]]],
    ["ru-RU", [["какой у меня процент побед в башне", "wr [rule=tower]"], ["с каким оружием я чаще всего играю", "most weapon game"], ["какому оружию я чаще проигрываю", "worst foe"], ["как победить снайпера", "howto [foe=class:charger]"], ["найди manta maria", "!search manta maria"]]],
    ["ja-JP", [["ヤグラの平均デスは", "death.avg [rule=tower]"], ["どのブキに一番負けてる", "worst foe"], ["どのブキで一番勝ってる", "best weapon"], ["チャージャーの対策は", "howto [foe=class:charger]"], ["マンタマリア号を検索して", "!search マンタマリア号"], ["集中モードをオンにして", "!set focus"], ["アサリに絞って", "!filter [rule=clams]"]]],
    ["ko-KR", [["타워에서 평균 데스가 몇이야", "death.avg [rule=tower]"], ["어떤 무기한테 제일 많이 져", "worst foe"], ["차저 상대로 어떻게 해", "howto [foe=class:charger]"], ["만타 마리아호 검색해 줘", "!search 만타 마리아호"]]],
    ["zh-CN", [["我在塔楼平均阵亡几次", "death.avg [rule=tower]"], ["我最常输给什么武器", "worst foe"], ["怎么对付狙击枪", "howto [foe=class:charger]"], ["搜索烟管鱼市场", "!search 烟管鱼市场"]]],
    ["zh-TW", [["我在塔樓平均陣亡幾次", "death.avg [rule=tower]"], ["怎麼對付狙擊槍", "howto [foe=class:charger]"]]],
  ];
  for (const [lang, l] of all) {
    const m = mindOf(lang);
    for (const [q, what] of l) assertEquals(short(m.mean(q)), what, `${lang}: ${q}`);
  }
});

Deno.test("the newer questions, in every language: small talk, moments of a match, dates, ranks of achievements", () => {
  // One way of asking each, as the language files have it: the whole sentence means that and nothing else.
  for (const ui of UI_LANGS) {
    const l = speechOf(LANGS[ui]), m = new Mind(l, { maps: MAPS, weapons: GUNS, tiers: [{ id: "d", name: "diamant" }] }, LANGS[ui]);
    for (const ask of ["stress", "love", "date", "sing", "salmon", "cheer", "price", "privacy", "maker", "defisleft", "peakwhen", "worstmate", "achtier", "do.clear"]) {
      const x = list(l.ask[ask]).flatMap(ways)[0].replace("{tier}", "diamant"), k = m.mean(x);
      assert(k?.kind === "ask" && k.said.ask === ask, `${ui} ${ask}: ${x} → ${JSON.stringify(k)}`);
    }
    // What to do at some point of a match: the advice of that moment.
    for (const s of ["numbers", "open", "end", "warmup", "loss", "kill", "review", "weapon"]) {
      assert(l.say[`pro.${s}`], `${ui} pro.${s}`);
      const at = list(l.words![`s.${s}`]).flatMap(ways)[0], { spans } = m.tagger.read(at);
      assert(spans.some((x) => x.is.some(([k]) => k === `s.${s}`)), `${ui} s.${s}: ${at}`);
    }
  }
});

Deno.test("one or several, and the small words that change with a name", () => {
  const all = (lang: AppLang, text: string, l: number[]) => l.map((n) => tell(lang, text, { n })).join(", ");
  assertEquals(all("fr-FR", "{n} {n#mort|morts}", [0, 1, 2]), "0 mort, 1 mort, 2 morts");
  assertEquals(all("en-US", "{n} {n#death|deaths}", [0, 1, 2]), "0 deaths, 1 death, 2 deaths");
  assertEquals(all("ru-RU", "{n} {n#победа|победы|побед}", [1, 3, 5, 11, 21, 22, 6.2]), "1 победа, 3 победы, 5 побед, 11 побед, 21 победа, 22 победы, 6.2 победы");
  assertEquals(tell("fr-FR", "{n#C'est|Ce sont} {n} {n#point|points}", { n: "1" }), "C'est 1 point"); // a figure already written out
  // Korean: what follows a name depends on its last sound.
  assertEquals([["타워", "판"], ["스피너", "공항"]].map(([a, b]) => tell("ko-KR", "{a}는 {b}와 {b}이에요, {a}로", { a, b })), ["타워는 판과 판이에요, 타워로", "스피너는 공항과 공항이에요, 스피너로"]);
  assertEquals([45, 56, 71, 10].map((n) => tell("ko-KR", "{n}예요 {n}으로", { n })), ["45예요 45로", "56이에요 56으로", "71이에요 71로", "10이에요 10으로"]);
  // Each language has all its forms, everywhere.
  for (const lang of UI_LANGS) {
    const forms = { ru: 3, ja: 0, ko: 0, "zh-CN": 0, "zh-TW": 0 }[lang as string] ?? 2;
    for (const [k, v] of Object.entries(SPEECH[lang].say)) for (const [, name, f] of (v as string).matchAll(/\{(\w+)#([^}]*)\}/g)) assert(f.split("|").length === forms && (v.includes(`{${name}}`) || v.includes("{x}") || k.startsWith("u.") || k === "stars"), `${lang} ${k}: ${v}`);
  }
});

Deno.test("how long: said in full, at least a minute", () => {
  const f = (min: number) => spell("fr-FR", min * 60_000).replace(/\s/g, " ");
  assertEquals([0, 1, 60, 89, 90, 119, 122, 200].map(f), ["1 minute", "1 minute", "60 minutes", "89 minutes", "1 heure et 30 minutes", "2 heures", "2 heures", "3 heures et 20 minutes"]);
  assert(!/\s/.test(spell("ja-JP", 95 * 60_000)));
});

Deno.test("a player's name by its sound", () => {
  assertEquals([alike("kiri", ["Mako", "Kiri★", "Rouge"]), alike("quirie", ["Mako", "Kiry", "Rouge"]), alike("bonjour", ["Mako", "Kiry"])], ["Kiri★", "Kiry", null]);
});

Deno.test("the short forms of the pages, read as they are meant", () => {
  const read = (lang: AppLang, s: string) => new Aloud(lang, dict(lang), speechOf(lang).aloud).text(s);
  assertEquals(read("fr-FR", "12 V – 1 D · +9,6"), "12 victoires, 1 défaite, plus 9,6");
  assertEquals(read("en-US", "12 W – 1 L"), "12 wins, 1 loss");
  assertEquals(read("de-DE", "12 S – 1 N"), "12 Siege, 1 Niederlage");
  assertEquals(read("es-ES", "12 V – 1 D"), "12 victorias, 1 derrota");
  // "Set" is September in Italian, and five matches; "so" is Sunday in German, and "so".
  assertEquals([read("it-IT", "il 42% dei tuoi set"), read("it-IT", "12 set 2026")], ["il 42% dei tuoi set", "12 settembre 2026"]);
  assertEquals([read("de-DE", "So gewinnst du"), read("de-DE", "Mi., 23. Dez.")], ["So gewinnst du", "Mittwoch, 23. Dezember"]);
  assertEquals([read("fr-FR", "mer. 23 déc."), read("fr-FR", "après 3+ déf."), read("fr-FR", "4 %, =")], ["mercredi 23 décembre", "après 3 défaites ou plus", "4 %"]);
  // The names of three figures that are said in full, and the sign before a place.
  const fr = new Aloud("fr-FR", dict("fr-FR"), speechOf("fr-FR").aloud), en = new Aloud("en-US", dict("en-US"), speechOf("en-US").aloud);
  assertEquals(fr.sentences({ title: "x", lines: [["K/A/D", "7 / 4 / 5"]] }), ["7 éliminations, 4 assistances, 5 morts."]);
  assertEquals(en.text("splats + assists"), "splats and assists");
});

// ------------------------------------------------------------------ on real matches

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
/** A conversation in writing, with a window that does what it is told. */
function talkTo(app: App, now: Date, did: WindowOrder[] = []) {
  const t: Conversation = new Conversation({ app, link: { open() {}, configure() {} } as never, say() {}, stop() {}, show: (page) => did.push({ do: "show", page }), sleep() {}, dir: "", pick: () => 0, now: () => now, window: (o) => (did.push(o), setTimeout(() => t.shown({ n: o.n, ok: true, total: 2, items: ["Manta Maria", "x"], name: "Manta Maria", what: "Tour" }), 1), true) });
  return { t, ask: async (q: string) => (await t.turn(q, { typed: true, named: true }))?.parts.map((p) => p.text).join(" ") ?? "" };
}
const broken = /\b(undefined|null|NaN|Infinity)\b|[{}]|\/\/|\s,|(?<!\d),,/;

Deno.test("every question has its answer, in French during a session and after it, and in the ten other languages", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!, rows = app.repo.allMatches({ accountId: id });
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const fill = (s: string, l: Speech, t: Conversation) => s.replace(/\{(\w+)\}/g, (_, k) => (k === "map" ? t.mind.called.map[0] : k === "weapon" ? t.mind.called.weapon[0] : k === "rule" ? list(l.rules.zones!)[0] : k === "page" ? list(l.pages.sessions)[0] : k === "term" ? list(l.terms!.xp)[0] : k === "n" ? list(l.numbers["5"])[0] : "x"));
    const NOT = ["yes", "no", "more", "after", "repeat", "hush", "sleep", "ability", "coachhow"];
    for (const at of [now, new Date(now.getTime() + 5 * 3600_000)]) {
      const { t, ask } = talkTo(app, at);
      t.prepare();
      for (const k of Object.keys(FR.ask)) {
        if (NOT.includes(k)) continue;
        const q = fill(list(FR.ask[k]).flatMap(ways)[0], t.l, t), said = await ask(q);
        assert((said.length > 1 || k.startsWith("do.")) && !broken.test(said) && t.heard?.ask !== null, `${k} « ${q} »: ${said}`);
      }
      t.close();
    }
    for (const ui of UI_LANGS.filter((x) => x !== "fr")) {
      await app.saveSettings({ lang: LANGS[ui] });
      const { t, ask } = talkTo(app, now), l = speechOf(LANGS[ui]);
      t.prepare();
      const some = ["session", "xp", "best", "with", "foe", "why", "howto", "lastscore", "build", "nextbadge", "factors", "bestsession", "at", "whenmap", "coach", "teamkills"];
      for (const k of some) {
        if (!l.ask[k]) continue;
        const q = fill(list(l.ask[k]).flatMap(ways)[0], l, t), said = await ask(q);
        assert(said.length > 1 && !broken.test(said), `${ui} ${k} « ${q} »: ${said}`);
      }
      // The examples of the settings page work as they are written.
      for (const q of Object.values(t.examples()).flat()) {
        const said = await ask(q);
        assert(!broken.test(said) && t.heard?.ask !== null && (t.missed.length === 0 || t.missed[0].text !== q), `${ui} « ${q} »: ${said}`);
      }
      t.close();
    }
    assert(rows.length > 0);
  });
});

Deno.test("the figures are those of the matches, and the filters those of the sentence", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!, rows = app.repo.allMatches({ accountId: id }), g = new Figures({ rows, team: () => app.repo.teamRows({ accountId: id }), gapMin: 60, now }), done = (l: typeof rows) => l.filter((r) => r.outcome === "win" || r.outcome === "loss");
    const tower = rows.filter((r) => r.rule === "tower" && r.mode !== "private"), wins = done(tower).filter((r) => r.outcome === "win").length;
    assertEquals([g.select({ rule: "tower" }).length, g.value("wr", null, g.select({ rule: "tower" }))!.w], [tower.length, wins]);
    const deaths = tower.filter((r) => r.deaths != null), mean = deaths.reduce((a, r) => a + r.deaths!, 0) / deaths.length;
    assert(Math.abs(g.value("death", "avg", g.select({ rule: "tower" }))!.v - mean) < 1e-9);
    assertEquals(g.value("kill", "max", g.select({}))!.v, Math.max(...rows.filter((r) => r.mode !== "private").map((r) => r.kills ?? 0)));
    // Said: the same percentage, the same number of matches.
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const { t, ask } = talkTo(app, now), p = Math.round(wins / done(tower).length * 100), said = await ask("mon taux de victoire en tour");
    assert(said.includes(`${p} %`) && said.includes(String(wins)), `${said} (${p} %, ${wins})`);
    // The question goes on with "and".
    assertMatch(await ask("et mes morts"), /Tour/);
    assertMatch(await ask("et en zones"), /Zones/);
    assertMatch(await ask("comment battre un fusil"), /fusil/);
    assertMatch(await ask("et en tour"), /fusil.*Tour|Tour.*fusil/); // still about chargers
    assertMatch(await ask("c'est quoi les maps"), /\d/);
    assertMatch(await ask("et après"), /^(Dans|Ensuite)/);
    t.close();
  });
});

Deno.test("the English names of the game, written in any language; a figure is a weapon only where one is expected", async () => {
  const id = (n: number, kind = "Weapon") => btoa(`${kind}-${n}`), l = speechOf("fr-FR"), n52 = figureOf(l, "52");
  const names = new Map(fromEnglish("fr-FR", l, [{ id: id(1, "VsStage"), name: "Canyon aux colonnes" }], [{ id: id(51), name: "Calibre 2000 chic" }, { id: id(50), name: "Calibre 2000" }, { id: "odd", name: "?" }]));
  assertEquals([names.get("scorch gorge"), names.get(`${n52} gal`), names.get(`${n52} gal deco`), names.get("rainmaker")], ["canyon aux colonnes", "calibre deux mille", "calibre deux mille chic", "bazookarpe"]);
  // "The .52": the kit the player has most, first in the list.
  assertEquals(names.get(n52), "calibre deux mille chic");
  // Two weapons that differ by their figure are two weapons.
  const guns = [{ id: "85", name: "N-ZAP 85" }, { id: "89", name: "N-ZAP 89" }, { id: "2", name: "Calibre 2000" }, { id: "3", name: "Calibre 3000" }], m = new Mind(l, { maps: MAPS, weapons: guns.slice(0, 1), met: guns }, "fr-FR");
  for (const [q, weapon] of [["n-zap quatre vingt-neuf", "89"], ["n-zap quatre vingt-cinq", "85"], ["le calibre trois mille", "3"], ["calibre deux mille", "2"]]) assertEquals(m.reader.read(`mes morts avec ${q}`).f, { weapon }, q);
  await withApp(async (app, now) => {
    app.repo.upsertNames("fr-FR", [{ kind: "weapon", key: id(50), name: "Calibre 2000" }]);
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const { t, ask } = talkTo(app, now);
    for (const q of ["mes stats avec le .52 gal", "avec le 52", "52", "je vaux quoi au 52"]) assertMatch(await ask(q), /Calibre 2000/);
    assertMatch(await ask("et sur mes 52 derniers matchs"), /Calibre 2000 .*52 derniers matchs/);
    assertMatch(await ask("mon taux de victoire en tower control"), /Tour/);
    assertMatch(await ask("pause 52"), /52 minutes/);
    await ask("je suis là");
    assert(!/minutes/.test(await ask("cinquante")));
    t.close();
  });
});

Deno.test("what follows a question stays on the same side, and asks when the next one is", async () => {
  await withApp(async (app, now) => {
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const { t, ask } = talkTo(app, now);
    await ask("comment battre un fusil");
    const roller = await ask("et un rouleau ?");
    assertMatch(roller, /rouleau/);
    assert(!/fusil/.test(roller), roller);
    assertMatch(await ask("et contre un blaster ?"), /blaster/);
    // "With" is the player's own weapon.
    assert(!/contre/.test(await ask("et avec un pinceau ?")));
    await ask("c'est quoi la suite");
    assertMatch(await ask("et en palourdes ?"), /^(Palourdes|C'est maintenant|Je ne vois pas de Palourdes)/);
    t.close();
  });
});

Deno.test("typed too fast: letters missing or swapped, and the short forms of messages", async () => {
  assertEquals([gap("palourdse", "palourdes", 2), gap("mort", "morts", 2), gap("zones", "tour", 2)], [1, 1, 3]);
  await withApp(async (app, now) => {
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const { t, ask } = talkTo(app, now), same = async (a: string, b: string) => assertEquals(await ask(a), await ask(b), a);
    await same("cb de mort en palourdse", "combien de morts en palourdes");
    await same("jsuis a combien en zones", "je suis à combien en zones");
    await same("c koi mon wr en tuor", "c'est quoi mon taux de victoire en tour");
    await same("y a quoi demain a 21h", "il y a quoi demain à 21 heures");
    // A word that SPLATS knows is left as it is, and nonsense stays nonsense.
    assertEquals(t.heard?.ask, "at");
    assertMatch(await ask("blorf zindou kapla"), /pas (compris|saisi)|échappé/);
    // What was not understood is not given back as a guess.
    assert(!/blorf/.test(await ask("blorf zindou")));
    t.close();
  });
});

Deno.test("rankings: as many as asked, the next one, the other end; teammates; how many matches reach a figure", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!, rows = app.repo.allMatches({ accountId: id }), g = new Figures({ rows, team: () => app.repo.teamRows({ accountId: id }), gapMin: 60, now });
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const { t, ask } = talkTo(app, now);
    const worst = g.rank("map", "wr", "worst", {}).list, best = g.rank("map", "wr", "best", {}).list, pc = (v: number) => `${Math.round(v * 100)} %`;
    const three = await ask("mes trois pires maps");
    assert([1, 2].every((i) => three.includes(pc(worst[i].v))), `${three} ≠ ${worst.slice(0, 3).map((x) => pc(x.v))}`);
    assertMatch(await ask("et la troisième"), new RegExp(`${Math.round(worst[2].v * 100)} %|${worst[2].w}`));
    // Heard without its name, just after: it is for SPLATS. A number alone may not be.
    assertEquals([t.score("et la meilleure"), t.score("deux") < 1], [1, true]);
    assertMatch(await ask("et la meilleure"), new RegExp(`${Math.round(best[0].v * 100)} %|${best[0].w}`));
    // Without "et", it is a question of its own.
    await ask("où est-ce que je suis le plus nul");
    assertEquals(t.heard?.ask, "worst");
    const mate = g.rank("mate", "wr", "worst", {}).list[0];
    assertMatch(await ask("avec qui je perds"), new RegExp(mate.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    // "More than eight" is nine or more.
    const l = g.select({}), n = (k: number) => l.filter((r) => (r.kills ?? -1) >= k).length;
    assertEquals([g.atLeast("kill", 8, l), g.atLeast("kill", 9, l)], [n(8), n(9)]);
    assertMatch(await ask("combien de matchs avec au moins 8 kills"), new RegExp(`(^|\\D)${n(8).toLocaleString("fr-FR").replace(/\s/g, "\\s?")}(\\D|$)`));
    assertMatch(await ask("combien de matchs avec plus de 8 kills"), new RegExp(`(^|\\D)${n(9).toLocaleString("fr-FR").replace(/\s/g, "\\s?")}(\\D|$)`));
    t.close();
  });
});

Deno.test("and the best one? and the second? in every language, and as they are heard", async () => {
  const all: Record<UiLang, string[]> = {
    fr: ["et la meilleure", "hé la meilleure", "la meilleure", "et mes trois meilleures", "hé la deuxième", "l la troisième"], en: ["and the best", "the best one", "and my three best", "and the second one"], de: ["und die beste", "und die zweite"], es: ["y el mejor", "y el segundo"], it: ["e la migliore", "e la seconda"],
    nl: ["en de beste", "en de tweede"], ru: ["а лучшая", "а вторая"], ja: ["一番いいのは", "二番目は"], ko: ["제일 좋은 건", "두 번째는"], "zh-CN": ["那最好的呢", "第二个呢"], "zh-TW": ["那最好的呢", "第二个呢"], // in the characters Vosk writes
  };
  await withApp(async (app, now) => {
    for (const ui of UI_LANGS) {
      await app.saveSettings({ lang: LANGS[ui], micro: { ...app.settings().micro, coach: 0 } });
      const { t, ask } = talkTo(app, now), worst = list(speechOf(LANGS[ui]).ask.worst).flatMap(ways)[0];
      for (const q of all[ui]) {
        await ask(worst);
        assertEquals([t.heard?.ask, t.score(q)], ["worst", 1], `${ui}: ${q}`);
        const said = (await t.turn(q, { named: false }))?.parts[0]?.text ?? "";
        assert(said && !broken.test(said) && t.heard?.text === q, `${ui}: ${q} → ${said}`);
      }
      t.close();
    }
  });
});

Deno.test("what a badge or an achievement asks for; a player by their name; a goal put and taken away", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!;
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const server = await startServer({ app, basePort: 47890 });
    try {
      Deno.mkdirSync(app.paths.run, { recursive: true });
      const { t, ask } = talkTo(app, now), all = achPayload(app.repo, id, new Localizer(app.repo.lexicon(), "fr-FR"), 60, "fr-FR", now).items, one = all.find((x) => x.done && x.name && x.desc)!, todo = all.find((x) => !x.done && x.name && x.desc)!;
      assertMatch(await ask(`c'est quoi le succès ${one.name}`), /déjà/);
      const how = await ask(`comment débloquer le succès ${todo.name}`);
      assert(how.toLowerCase().includes(todo.name!.toLowerCase()) && !/déjà/.test(how), how);
      assertMatch(await ask("comment avoir un truc qui n'existe pas"), /ne trouve pas/);
      const met = recurring(app.repo.teamRows({ accountId: id }), 0)[0];
      assertMatch(await ask(`tu connais ${met.name} ?`), new RegExp(`${met.with.n} match|${met.with.n.toLocaleString("fr-FR")}`));
      assertMatch(await ask("j'ai déjà joué avec Personne Du Tout ?"), /pas ce joueur|aucun de tes matchs/);
      await ask("mon objectif c'est 2500 en tour");
      assertEquals(goalsOf(app.repo, id).tower, 2500);
      await ask("supprime mon objectif en tour");
      assertEquals(goalsOf(app.repo, id).tower ?? null, null);
      assertMatch(await ask("supprime mon objectif en tour"), /pas d'objectif/);
      // The switch of the sounds, and nothing of the voice.
      await ask("coupe les sons");
      assertEquals([app.settings().access.sound, app.settings().voice.on], [false, false]);
      await ask("remets les sons");
      assertEquals(app.settings().access.sound, true);
      t.close();
    } finally {
      await server.close();
    }
  });
});

Deno.test("the app in another language: nothing is left of the one before", async () => {
  await withApp(async (app, now) => {
    await app.saveSettings({ lang: "fr-FR" });
    const { t, ask } = talkTo(app, now), french = /(^|[^\p{L}])(tu|ta|tes|une|contre|matchs|le|les)(?!\p{L})/iu;
    for (const q of ["coache-moi", "comment battre un fusil", "mes morts en tour"]) assertMatch(await ask(q), french);
    await app.saveSettings({ lang: "en-US" });
    for (const q of ["coach me", "how do i beat a charger", "and in zones", "how many times do i die in tower"]) {
      const said = await ask(q);
      assert(said && !french.test(said), said);
    }
    t.close();
  });
});

Deno.test("SPLATS driven in writing: a page, a search and the first one, a setting, a goal, a theme", async () => {
  await withApp(async (app, now) => {
    const did: WindowOrder[] = [], { t, ask } = talkTo(app, now, did);
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    await ask("ouvre les builds en tour");
    assertEquals([did.at(-1)!.do, did.at(-1)!.page, (did.at(-1)!.filter as { rule: string }).rule], ["open", "analysis/builds", "tower"]);
    assertMatch(await ask("cherche manta maria"), /Manta Maria/);
    assertMatch(await ask("le premier"), /Manta Maria/);
    assertEquals(did.slice(-2).map((x) => x.do), ["search", "pick"]);
    await ask("mets le thème violet");
    assertEquals(app.settings().theme, "purple");
    await ask("active le mode concentration");
    assertEquals(app.settings().focus, true);
    await ask("désactive le mode concentration");
    assertEquals(app.settings().focus, false);
    await ask("clique sur performance");
    assertEquals([did.at(-1)!.do, did.at(-1)!.name], ["click", "performance"]);
    t.close();
  });
});

Deno.test("the coach: a word when it is wanted, then whether it helped; nothing kept when it goes", async () => {
  await withApp(async (app, now) => {
    const id = app.accountId!;
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 2 } });
    const { t, ask } = talkTo(app, now), said = await ask("coache-moi");
    assert(said.length > 60 && !broken.test(said), said);
    assert(JSON.parse(app.repo.getMeta(notesKey(id)) ?? "[]").length > 0);
    assertMatch(await ask("tes conseils ça marche"), /\d/);
    t.close();
    // Never: not a word of advice after an answer.
    await app.saveSettings({ micro: { ...app.settings().micro, coach: 0 } });
    const quiet = talkTo(app, now);
    for (let i = 0; i < 6; i++) assertEquals((await quiet.ask("mon taux de victoire en zones")).split(/(?<=[.!?…]) /).length <= 2, true);
    quiet.t.close();
  });
});

Deno.test("what the pages show is read, and can be asked for", async () => {
  await withApp(async (app, now) => {
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const server = await startServer({ app, basePort: 47880 }), pages = new Pages({ base: () => `http://127.0.0.1:${server.port}`, lang: () => "fr-FR", log: app.log });
    try {
      const seen = await pages.tour("sessions"), text = JSON.stringify(seen);
      assert(seen.length > 0 && seen[0].blocks.length > 2, text.slice(0, 300));
      const n = app.repo.allMatches({ accountId: app.accountId! }).length;
      assert(n > 0 && /\d/.test(text) && !/undefined|NaN/.test(text));
    } finally {
      pages.close();
      await server.close();
    }
    void now;
  });
});

Deno.test("every page of the tour can be read: none asks for what the reader does not have (1.9.8)", async () => {
  await withApp(async (app) => {
    await app.saveSettings({ lang: "fr-FR", micro: { ...app.settings().micro, coach: 0 } });
    const server = await startServer({ app, basePort: 47885 }), pages = new Pages({ base: () => `http://127.0.0.1:${server.port}`, lang: () => "fr-FR", log: app.log }), bad: string[] = [];
    try {
      const last = app.repo.allMatches({ accountId: app.accountId! }).at(-1)!;
      for (const page of TOUR(last.key, null)) {
        const seen = await pages.tour(page).catch((e) => void bad.push(`${page}: ${String(e).split("\n")[0]}`));
        if (seen && !seen.some((x) => x.blocks.length)) bad.push(`${page}: nothing on it`);
      }
      assertEquals(bad, []);
    } finally {
      pages.close();
      await server.close();
    }
  });
});

Deno.test("the settings of those who do not hear: off by default, nothing odd kept", () => {
  assertEquals(cleanAccess({}), ACCESS_DEFAULT);
  assertEquals([ACCESS_DEFAULT.captions, ACCESS_DEFAULT.flash, ACCESS_DEFAULT.vibrate], [false, false, false]);
  assertEquals(cleanAccess({ captions: true, size: 9, flash: "yes" }), { ...ACCESS_DEFAULT, captions: true });
});

Deno.test("the folder of the assistant only reaches the app through its public names", async () => {
  const dir = fileURLToPath(new URL("../voice", import.meta.url));
  for await (const e of Deno.readDir(dir)) {
    if (!e.name.endsWith(".ts")) continue;
    for (const [, from] of (await Deno.readTextFile(`${dir}/${e.name}`)).matchAll(/(?:from|import)\s+"([^"]+)"/g)) assert(/^(splats\/|\.\/|node:)/.test(from), `${e.name}: ${from}`);
  }
});
