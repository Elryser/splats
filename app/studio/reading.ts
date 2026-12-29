// The match on screen, counted by itself (1.9.6). The live reading (film/live.ts) follows the game's source in OBS; when a match of the set ends, the
// studio has its winner, its score, its map, its mode and its eight players a few seconds later, whoever films: a player of the set, or a caster who only
// watches, whom SplatNet never tells anything. A match being played shows nothing before its end; the one a caster comments is followed as it goes, with
// the facts worth saying. What was read stays until the history has the match: its own figures then take its place (1.9.7). Nothing leaves the PC, no
// picture is kept.
import type { App } from "../app.ts";
import type { Rule } from "../types.ts";
import type { Studio } from "./service.ts";
import type { Over } from "../film/live.ts";
import { recognise } from "../film/recognise.ts";
import { whoIs } from "../film/names.ts";
import { dict, fill } from "../i18n_server.ts";
import { Localizer } from "../lexicon/localize.ts";
import { Above, dotsOf } from "../ui/js/vision/above.js";
import { type Film, lastPoints, left, thrown } from "../ui/js/vision/facts.js";
import type { PointsIn } from "./points.ts";
import { storyOf } from "./story.ts";
import { namesOf } from "../ui/js/vision/names.js";
import { stageIdOf } from "../ui/js/plans.js";
import { complete, filmOfAny, ruleSeen, sameMatch } from "../ui/js/vision/watcher.js";
import { inkHex } from "../ui/js/vision/ink.js";
import { gunOf } from "../ui/js/vision/icons.js";
import { airLang, knownNames } from "./studio_api.ts";
import { byHand, cleanCard, currentGame, fillFromPicture, forgetGame, leftTeam, onMap, openGame, type Seen, setFromHistory, type Show, type Side, turnRead, withGame, wonBy } from "./show.ts";

/** The match a name was written for begins within this long. */
const NAMED_MS = 45_000;
const PLANS = new URL("../ui/plans/", import.meta.url), json = async (f: string) => JSON.parse(await Deno.readTextFile(new URL(f, PLANS)));
/** The film of the match is looked at this often while it is commented. */
const TICK_MS = 1000;
/** A fact goes on air by itself from this weight on, and not more often than this. */
const STRONG = 0.74, FACT_GAP_MS = 25_000, FACTS = 12;
const rest = () => new Promise<void>((ok) => setTimeout(ok));
const other = (s: Side): Side => (s === "a" ? "b" : "a");

export type Fact = { id: string; t: number; side: Side | null; text: string; weight: number; good: boolean };
type Four = { side: Side; weapons: ({ name: string; img: string | null; special: string | null } | null)[]; names: string[]; up: number; ready: number; left: number | null };
export type Match = { t: number; still: boolean; rule: Rule | null; stageName: string | null; four: [Four, Four]; sure: boolean };
/** A match read on the picture and put on the score, until the history has it; `won`: which four of the picture won, the ones on the left being 0. */
type Counted = { at: string; key: string | null; raw: Over["raw"]; like: (Record<string, number> | null)[]; deaths: number[]; len: number; turf: boolean; won: 0 | 1 | null; /** the caster said it was no map of the set */ out?: boolean; /** its film when most of it was seen, and whose team was on the left (1.9.8) */ film?: Film | null; first?: Side };
/** Matches read and still waiting for the history. */
const WAITING = 12;
/** The scenes a match that begins puts an end to. */
const BREAKS = ["between", "teams", "start", "pause"];

export class Reading {
  /** The caster said that the two teams are the other way round, for the match on screen. */
  turned = false;
  /** What was read of the maps that wait for their winner, each known by when it ended (1.9.8). */
  private waiting: { seen: Seen; first: Side }[] = [];
  /** The mode and the stage SPLATS put on a map by itself: they give way to what it sees later. */
  private mine = new Map<number, Pick<Seen, "rule" | "stageId">>();
  /** One match goes on the score after the other. */
  private work: Promise<unknown> = Promise.resolve();
  facts: Fact[] = [];
  /** The match being commented, for the page of the studio. */
  match: Match | null = null;
  private plans: Promise<{ no: number; dots: ReturnType<typeof dotsOf> }[]> | null = null;
  private ground = new Above(rest);
  /** The match the stage was told for has started: the next view from above before a start is another match's. */
  private started = false;
  private looking = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private said = new Set<string>();
  private saidAt = 0;
  private counted: Counted[] = [];
  /** The inks of the match on screen, or of the last one, for each team: the studio wears them (1.9.7). */
  inks: { a: string; b: string } | null = null;

  constructor(private app: App, private studio: Studio) {}

  private show(): Show | null {
    return this.app.accountId ? this.studio.show(this.app.accountId) : null;
  }
  /** A set is on air and counts by itself. */
  get wanted() {
    const s = this.show();
    return !!s?.onAir && s.kind === "set" && s.look.auto;
  }
  /** Whoever is here comments: the game on screen is not theirs. */
  casting() {
    const s = this.show();
    return !!s?.onAir && s.kind === "set" && (!s.own || s.watch);
  }
  /** Another set: its teams wear their own colours until its first match is on the picture. */
  fresh() {
    this.inks = null;
    this.turned = false;
    this.counted = [];
    this.waiting = [];
    this.mine.clear();
  }
  /** The first map that waits for its winner, and what was read of it: nothing any more once SPLATS was closed meanwhile. */
  get asked(): { n: number; seen: Seen | null; first: Side | null } | null {
    const s = this.show(), n = s && openGame(s);
    if (!s || n === null) return null;
    const w = this.waiting.find((x) => x.seen.at === s.games[n].at);
    return { n, seen: w?.seen ?? null, first: w?.first ?? null };
  }
  /** The mode and the stage seen go on that map. What SPLATS had put there itself gives way (1.9.8), never what was chosen. */
  private on(acc: string, i: number, m: Pick<Seen, "rule" | "stageId">): Show {
    const s = this.show()!, base = this.loose(s, i, m), next = onMap(base, i, m), was = this.mine.get(i), g = next.games[i], from = base.games[i];
    // A map planned for later came first: it is the caster's, not ours.
    if (next.games.every((x, k) => k === i || x === base.games[k])) this.mine.set(i, { rule: from.rule === null ? g.rule : was?.rule ?? null, stageId: from.stageId === null ? g.stageId : was?.stageId ?? null });
    else this.mine.delete(i);
    return g.rule === s.games[i].rule && g.stageId === s.games[i].stageId ? s : this.studio.write(acc, next);
  }
  private loose(s: Show, i: number, m: Pick<Seen, "rule" | "stageId">): Show {
    const g = s.games[i], w = this.mine.get(i);
    return withGame(s, i, { rule: w && m.rule && g.rule === w.rule ? null : g.rule, stageId: w && m.stageId && g.stageId === w.stageId ? null : g.stageId });
  }
  /** Whose team is on the left. */
  private first(s: Show, m: Pick<Seen, "players">, known: { a: string[]; b: string[] }) {
    const l = leftTeam(s, m, known);
    return this.turned ? { side: other(l.side), sure: true } : l;
  }

  private stages() {
    return this.plans ??= (async () => {
      const index = await json("index.json"), out: { no: number; dots: ReturnType<typeof dotsOf> }[] = [];
      for (const no of Object.keys(index)) {
        const s = index[no].rules.turf.states[0];
        out.push({ no: Number(no), dots: dotsOf(await json(`${no}-turf${s ? `-${s}` : ""}.json`), index[no]) });
        await rest();
      }
      return out;
    })().catch((e) => {
      this.plans = null;
      throw e;
    });
  }
  /** The stage of the match on the picture, once a view from above has told it. */
  get stageId(): string | null {
    return this.ground.no ? stageIdOf(this.ground.no) : null;
  }
  /** The stage is the one of the match to come, not of the last one; and when its name was read. */
  private ahead = false;
  private namedAt = 0;
  /** The game wrote the name of the next map (1.9.7). */
  async named(no: number, at = Date.now()) {
    const ground = this.ground = Object.assign(new Above(rest), { no });
    this.started = false;
    this.ahead = true;
    this.namedAt = at;
    // The match that has just ended goes on its own map first.
    await this.work;
    const acc = this.app.accountId, s = this.show(), i = s && this.wanted ? currentGame(s) : null;
    if (acc && i !== null && this.ground === ground) this.on(acc, i, { rule: null, stageId: stageIdOf(no) });
  }
  /** The name of the next match's mode was written between its banners (1.9.8): its map has it before the clock is even there. */
  async announced(rule: Rule | null) {
    if (!rule) return;
    await this.work;
    const acc = this.app.accountId, s = this.show(), i = s && this.wanted ? currentGame(s) : null;
    if (acc && i !== null) this.on(acc, i, { rule, stageId: null });
  }
  /** The stage may be on the picture, whole and from above. */
  async wide(px: Uint8ClampedArray, when: "start" | "end") {
    if (this.looking) return;
    if (when === "start") {
      if (this.started) this.ground = new Above(rest);
      this.started = false;
      this.ahead = true;
    }
    const g = this.ground;
    if (g.no) return;
    this.looking = true;
    try {
      if (!(await g.see(px, await this.stages(), when)) || g !== this.ground) return;
      await this.work;
      const acc = this.app.accountId, s = this.show(), stageId = stageIdOf(g.no!);
      if (!acc || !s || !this.wanted) return;
      if (when === "start") {
        const i = currentGame(s);
        if (i !== null) this.on(acc, i, { rule: null, stageId });
      } else {
        // Behind the result: the map that has just been played.
        const i = s.games.findLastIndex((x) => x.read);
        if (i >= 0 && !s.games[i].stageId) this.on(acc, i, { rule: null, stageId });
      }
    } finally {
      this.looking = false;
    }
  }

  /** Another match is on the picture; `start`: seen from its first second. */
  begin(start = true) {
    this.started = true;
    // Joined on the way, or nothing was said of this one: the stage seen before was another match's.
    if (!this.ahead || (!start && Date.now() - this.namedAt > NAMED_MS)) this.ground = new Above(rest);
    this.ahead = false;
    this.turned = false;
    this.facts = [];
    this.said.clear();
    const s = this.show();
    if (!s?.onAir || s.kind !== "set" || !this.app.accountId) return;
    if (start) this.back();
    if (this.casting()) this.follow();
  }
  /** The match has been there for a few seconds, seen from its start or not (1.9.8): it is on, unless it is one already counted that is shown again. */
  going() {
    const raw = this.app.live.live.sofar()?.raw;
    if (!raw || !this.counted.some((c) => sameMatch(c.raw, raw))) this.back();
  }
  /** The game is back on: so is its scene, when the studio changes scenes by itself. */
  private back() {
    const acc = this.app.accountId, s = this.show();
    if (acc && s?.onAir && s.kind === "set" && s.look.auto && s.look.autoScene && BREAKS.includes(s.scene)) this.studio.scene(acc, "live", new Date()).catch((e) => this.app.log.warn("the studio did not follow the match", e));
  }
  /** While somebody comments, the match is followed second after second. */
  follow(): true {
    if (this.timer !== null) return true;
    this.timer = setInterval(() => {
      if (!this.casting() && this.app.live.live.mode !== "watch") return this.stop();
      this.tick().catch((e) => this.app.log.warn("the match on screen was not followed", e));
    }, TICK_MS);
    Deno.unrefTimer(this.timer);
    return true;
  }
  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.match = null;
  }

  private known = (s: Show) => knownNames(this.app, this.app.accountId!, s);

  async tick() {
    const acc = this.app.accountId, live = this.app.live.live, s = this.show();
    if (!acc || !s || s.kind !== "set" || live.view().mode !== "watch") return void (this.match = null);
    const sc = await this.app.live.scenes.now(), v = live.view();
    if (!sc || v.mode !== "watch") return; // it has only just started, or it has just ended
    const loc = new Localizer(this.app.repo.lexicon(), this.app.settings().lang), guns = sc.weapons, names = sc.names, i = currentGame(s);
    const players = guns.map((weaponId, place) => ({ place, name: names[place], weaponId })), first = this.first(s, { players: players as Seen["players"] }, this.known(s)), side = (k: 0 | 1) => (k ? other(first.side) : first.side);
    const now = i === null ? null : s.games[i], rule = sc.rule;
    if (i !== null && rule && rule !== now?.rule && s.look.auto && s.onAir) this.on(acc, i, { rule, stageId: null });
    const kit = this.app.repo.kitOf(acc), special = (id: string) => loc.name("special", kit(id)?.specialId ?? "", "") || null;
    const weapon = (id: string | null) => (id ? { name: loc.name("weapon", id, ""), img: loc.img("weapon", id), special: special(id) } : null), stageId = sc.stageId ?? now?.stageId ?? null;
    const four = ([0, 1] as const).map((k): Four => {
      const at = [0, 1, 2, 3].map((n) => k * 4 + n);
      return { side: side(k), weapons: at.map((p) => weapon(guns[p])), names: at.map((p) => names[p]), up: at.filter((p) => !v.places[p].down).length, ready: at.filter((p) => v.places[p].ready).length, left: v.counts[k] };
    });
    this.wear(s, sc.film.ink ?? [null, null], first.side);
    this.match = { t: v.t, still: v.still, rule, stageName: stageId ? loc.name("stage", stageId, "") || null : null, four: four as [Four, Four], sure: first.sure };
    const air = new Localizer(this.app.repo.lexicon(), airLang(this.app, s)), words = dict(air.lang).sit as Record<string, string>, team = (k: Side) => s[k].name || dict(air.lang).studio[k === "a" ? "teamA" : "teamB"];
    const facts = sc.list.filter((x) => x.weight >= 0.42).map((x): Fact => {
      const of = x.side === null ? null : side(x.side as 0 | 1), who = x.k === null ? "" : names[x.k] || (guns[x.k] ? air.name("weapon", guns[x.k]!, "") : ""), one = words[`${x.id}One`];
      const text = fill(x.v.n === 1 && one ? one : words[x.id] ?? "", { ...x.v, name: who });
      return { id: `f:${x.id}${x.side ?? ""}${Math.round(x.t)}`, t: x.known, side: of, text: of ? `${team(of)}${air.lang.startsWith("fr") ? " : " : air.lang.startsWith("ja") || air.lang.startsWith("zh") ? "：" : ": "}${text}` : text, weight: x.weight, good: x.good };
    }).sort((a, b) => b.t - a.t);
    this.facts = facts.slice(0, FACTS);
    this.onAir(acc, s, facts);
  }
  /** The two teams take the colours of the match on the picture. @param first whose team is on the left */
  private wear(s: Show, ink: (number[] | null)[], first: Side) {
    const [l, r] = [inkHex(ink[0]), inkHex(ink[1])];
    if (!l || !r) return;
    const next = first === "a" ? { a: l, b: r } : { a: r, b: l };
    // Read again, an ink moves by a shade: the screen on air only changes for another one.
    if (this.inks && alikeInks(this.inks.a, next.a) && alikeInks(this.inks.b, next.b)) return;
    this.inks = next;
    if (s.look.inks) this.studio.tell();
  }
  /** The strongest facts go on air by themselves, when the caster wants it: one at a time, never over a card they chose. */
  private onAir(acc: string, s: Show, facts: Fact[]) {
    const fresh = facts.filter((f) => !this.said.has(f.id)), now = Date.now();
    for (const f of fresh) this.said.add(f.id);
    const f = fresh.filter((x) => x.weight >= STRONG).sort((a, b) => b.weight - a.weight)[0], busy = s.card && (!s.card.until || Date.parse(s.card.until) > now);
    if (!f || !s.look.facts || s.scene !== "live" || busy || now - this.saidAt < FACT_GAP_MS) return;
    this.saidAt = now;
    this.studio.write(acc, { ...(this.show() ?? s), card: cleanCard({ id: f.id, value: "", text: f.text }, new Date(now + s.look.cardSec * 1000).toISOString()) });
    Deno.unrefTimer(setTimeout(() => this.studio.tell(), s.look.cardSec * 1000 + 60));
  }

  /** What the map that has just ended was made of, until the next match is on the picture (1.9.8). */
  story(s: Show): PointsIn["story"] {
    const n = s.games.findLastIndex((g) => g.winner !== null), g = s.games[n], c = g && this.counted.find((x) => (x.key ? x.key === g.key : x.at === g.at));
    if (this.match || !g?.winner || !c?.film || !c.first) return null;
    const x = storyOf(c.film, g.winner === c.first ? 0 : 1, c.turf ? 180 : 300), [l, r] = x.wipes;
    return { ...x, n: n + 1, winner: g.winner, wipes: c.first === "a" ? { a: l, b: r } : { a: r, b: l } };
  }

  /** A match has ended on screen. */
  over(m: Over): Promise<void> {
    this.match = null;
    // Its own stage: the name of the next one may be written before its weapons are compared.
    const stageId = this.ground.no ? stageIdOf(this.ground.no) : null, done = this.work.then(() => this.ended(m, stageId));
    this.work = done.catch(() => {});
    return done;
  }
  private async ended(m: Over, stageId: string | null) {
    const acc = this.app.accountId, s = this.show();
    if (!acc || !s || !this.wanted || s.scene === "end") return void this.app.journal.note("obs", "not for the studio", { wanted: this.wanted, scene: s?.scene ?? null });
    // Shown again between two maps, it is on the score already, or the caster said it was none of them.
    if (this.counted.some((c) => sameMatch(c.raw, m.raw) && (c.out || s.games.some((g) => (c.key ? g.key === c.key : g.at === c.at))))) return void (this.app.journal.note("obs", "already on the score"), await this.rest(acc, s));
    const art = await this.app.live.pictures(), like = await this.app.live.live.likes(m.raw), guns = like.map((l) => gunOf(l)), made = filmOfAny(m.raw, { turf: m.turf, guns, art });
    if (!made) return void this.app.journal.note("obs", "too little of it", { from: m.raw.from, to: m.raw.to });
    const { film, len, who, L } = made, loc = new Localizer(this.app.repo.lexicon(), this.app.settings().lang), { tags, also } = namesOf({ cards: m.cards, words: m.commented ? [] : m.words }, { kills: film.eyes?.kills ?? [], who: m.commented ? null : who, L, down: film.down }), names = whoIs(this.app.repo, tags, also);
    const counts: Seen["left"] = m.turf ? [null, null] : [left(film, 0, len) ?? (m.raw.kind ? 100 : null), left(film, 1, len) ?? (m.raw.kind ? 100 : null)], rule = ruleSeen(m.raw) as Rule | null;
    const seen: Seen = {
      at: new Date(m.endedAt).toISOString(), rule, stageId, sec: Math.round(len), left: counts, winner: wonBy(counts),
      players: guns.map((weaponId, place) => ({ place, name: names[place], weaponId, weaponName: loc.name("weapon", weaponId ?? "", ""), ...(complete(m.raw, film) ? { deaths: film.down[place].length, specials: thrown(film, place) } : { deaths: null, specials: null }) })),
    };
    const first = this.first(s, { players: guns.map((weaponId, place) => ({ place, name: names[place], weaponId })) as Seen["players"] }, this.known(s)).side;
    this.wear(s, m.raw.ink, first);
    this.app.journal.note("obs", "a map is over", { rule, kind: m.raw.kind, stage: stageId, sec: seen.sec, left: counts, won: seen.winner, whole: m.whole, commented: m.commented, first, guns: guns.filter(Boolean).length, names: names.filter(Boolean).length, seen: film.check.covered, map: currentGame(s) });
    const c: Counted = { at: seen.at, key: null, raw: m.raw, like, deaths: film.down.map((l: unknown[]) => l.length), len, turf: m.turf, won: seen.winner, film: complete(m.raw, film) ? film : null, first }, hit = m.commented ? this.find(acc, c, m.key) : null;
    this.counted = [...this.counted, c].slice(-WAITING);
    // One of the history already, watched again: nothing has to be guessed.
    if (hit) {
      const next = setFromHistory(s, null, hit.match, hit.swapped ? other(first) : first);
      if (next) {
        c.key = hit.match.key;
        if (hit.swapped) c.first = other(first);
        return await this.put(acc, next);
      }
    }
    // Nobody won on the counters, or the picture left before the end: only the caster knows. Of your own match, SplatNet will say it.
    if (seen.winner === null || !m.whole) {
      if (!m.commented) return;
      const hand = byHand(s, seen.at);
      return hand ? await this.count(acc, s, { ...seen, winner: hand.winner === first ? 0 : 1 }, first) : await this.wait(acc, s, seen, first);
    }
    await this.count(acc, s, seen, first);
  }
  /** Nobody can tell who won: the map was played all the same (1.9.8). The set goes on with the next one, and this one waits for its winner. */
  private async wait(acc: string, s: Show, seen: Seen, first: Side) {
    const i = currentGame(s);
    this.app.journal.note("obs", "it waits for its winner", { map: i });
    if (i === null) return this.studio.tell();
    const g = fillFromPicture(this.on(acc, i, seen), { ...seen, winner: 0 }, first, i)?.games[i];
    if (!g) return;
    this.waiting = [...this.waiting, { seen, first }].slice(-WAITING);
    await this.put(acc, withGame(this.show()!, i, { ...g, winner: null, ko: false, open: true }));
  }
  /** The judges have shown who won (1.9.7): they answer the question, or put the point where it belongs when the counters were badly read. */
  async judged(raw: Over["raw"], won: 0 | 1 | null, share: number) {
    const acc = this.app.accountId, s = this.show(), c = this.counted.find((x) => x.raw === raw);
    this.app.journal.note("obs", "the judges", { won, share: Math.round(share * 100), known: !!c, history: !!c?.key });
    if (!acc || !s || !c || c.key || won === null) return;
    const w = this.waiting.find((x) => x.seen.at === c.at), n = s.games.findIndex((g) => g.open && g.at === c.at);
    if (w && n >= 0) {
      // All of the bar is a knockout, or a side without a point.
      return await this.count(acc, s, { ...w.seen, winner: won, left: lastPoints(w.seen.left, won, w.seen.rule, share > 0.99 || share < 0.01) }, w.first, n);
    }
    if (c.won === null || c.won === won) return;
    const i = s.games.findIndex((g) => g.read && g.at === c.at), g = s.games[i];
    if (!g) return;
    c.won = won;
    const lost = g.winner!, winner = other(lost), back = (n: number | null) => (n === null ? null : 100 - n), [x, y] = lastPoints([back(g[winner]), back(g[lost])], 0, g.rule).map(back);
    this.studio.write(acc, withGame(s, i, { winner, ko: x === 100, ...(winner === "a" ? { a: x, b: y } : { a: y, b: x }) }));
  }
  /** `n`: the map it was read for, when it waited for its winner. */
  private async count(acc: string, s: Show, seen: Seen, first: Side, n: number | null = null) {
    const i = n ?? currentGame(s), next = fillFromPicture(i === null ? s : this.loose(s, i, seen), seen, first, n);
    this.app.journal.note("obs", next ? "counted" : "not counted", { map: i, winner: seen.winner, first });
    if (!next) return this.studio.tell();
    const c = this.counted.find((x) => x.at === seen.at);
    if (c) c.won = seen.winner;
    // Answered while the next match is on: its scene stays.
    if (n === null) await this.put(acc, next);
    else this.studio.write(acc, next);
    this.answered();
  }
  private async put(acc: string, next: Show) {
    this.studio.write(acc, next);
    await this.rest(acc, next);
  }
  /** Between two maps. */
  private async rest(acc: string, s: Show) {
    if (s.look.autoScene && s.scene === "live") await this.studio.scene(acc, "between", new Date());
  }
  /** Maps that waited have their winner, however it came: the history can bring its own figures later. */
  answered() {
    const s = this.show();
    this.waiting = this.waiting.filter((w) => {
      const g = s?.games.find((x) => x.at === w.seen.at), c = this.counted.find((x) => x.at === w.seen.at);
      if (g?.winner && c) c.won = g.winner === w.first ? 0 : 1;
      return !!g?.open;
    });
  }

  /** The match of the history a match read is: the eight weapons, how many times each went down, how long it lasted. */
  private find(acc: string, c: Counted, key: string | null = null) {
    const all = this.app.live.history(), list = key ? all.filter((m) => m.key === key) : all, r = recognise({ like: c.like, deaths: c.deaths, len: key ? null : c.len, turf: c.turf }, list), hit = r.found[0];
    const match = hit && (key || r.sure) ? this.app.repo.getMatch(acc, hit.key) : null;
    return match && (match.outcome === "win" || match.outcome === "loss") ? { match, swapped: hit.swapped } : null;
  }
  /** Matches have just come into the history: what was read of them gives way to their own figures (1.9.7). */
  correct(acc: string, s: Show): Show {
    let next = s;
    for (const c of this.counted) {
      const i = c.key ? -1 : next.games.findIndex((g) => g.read && g.at === c.at), g = next.games[i], first = g?.open ? this.waiting.find((w) => w.seen.at === c.at)?.first : !g || c.won === null ? null : (c.won === 0) === (g.winner === "a") ? "a" : "b";
      if (!first) continue;
      const hit = this.find(acc, c), set = hit && setFromHistory(next, i, hit.match, hit.swapped ? other(first) : first);
      if (!set) continue;
      c.key = hit.match.key;
      next = set;
    }
    return next;
  }

  /** The caster answers: that team won the first map that waits. */
  async answer(side: Side) {
    const acc = this.app.accountId, s = this.show(), a = this.asked;
    if (!acc || !s || !a) return;
    if (a.seen && a.first) await this.count(acc, s, { ...a.seen, winner: side === a.first ? 0 : 1 }, a.first, a.n);
    else this.studio.write(acc, withGame(s, a.n, { winner: side, open: false }));
  }
  /** It was no map of the set: that one is in play again, without what was read of it. */
  skip() {
    const acc = this.app.accountId, s = this.show(), a = this.asked;
    if (!acc || !s || !a) return this.studio.tell();
    const c = this.counted.find((x) => x.at === s.games[a.n].at), g = s.games[a.n], w = this.mine.get(a.n);
    if (c) c.out = true;
    this.mine.delete(a.n);
    this.studio.write(acc, withGame(forgetGame(s, a.n), a.n, { rule: w && g.rule === w.rule ? null : g.rule, stageId: w && g.stageId === w.stageId ? null : g.stageId }));
    this.answered();
  }
  /** The two teams are the other way round: in the match on screen, else in the last one counted. */
  turn() {
    const acc = this.app.accountId, s = this.show();
    if (this.match) this.turned = !this.turned;
    else if (acc && s) this.studio.write(acc, turnRead(s));
    this.studio.tell();
  }

  /** What the page of the studio shows of it. */
  state() {
    const s = this.show(), live = this.app.live, i = s ? s.games.findLastIndex((g) => g.read && g.winner) : -1, v = live.live.view(), a = this.asked;
    // Somebody looks at it: what is watched is followed, on air or not.
    if (v.mode === "watch" && s?.kind === "set") this.follow();
    const m = this.match, now = v.mode === "watch" && m ? {
      ...m, t: v.t, still: v.still, again: v.again, away: v.away, moments: v.moments, places: v.places, turned: this.turned, hold: v.hold, at: v.at, bear: v.bear,
      four: m.four.map((x, k) => ({ ...x, up: [0, 1, 2, 3].filter((n) => !v.places[k * 4 + n].down).length, ready: [0, 1, 2, 3].filter((n) => v.places[k * 4 + n].ready).length, left: v.counts[k] ?? x.left })),
    } : null;
    return {
      on: live.prefs().on, obs: live.link.state, mode: live.live.mode, casting: this.casting(), match: now, facts: this.facts, inks: this.inks,
      /** Why the match on screen would not be counted; null when it will be. */
      not: !s || s.kind !== "set" ? null : !s.look.auto ? "auto" : !s.onAir ? "air" : s.scene === "end" ? "end" : null,
      asked: a ? { n: a.n + 1, left: a.seen?.left ?? null, sec: s!.games[a.n].sec } : null, last: s && i >= 0 ? { n: i + 1, winner: s.games[i].winner, a: s.games[i].a, b: s.games[i].b, ko: s.games[i].ko, sec: s.games[i].sec } : null,
    };
  }
}
/** The same ink, read twice. @param a @param b as #rrggbb */
const alikeInks = (a: string, b: string) => {
  const c = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)), p = c(a), q = c(b);
  return Math.hypot(...p.map((v, i) => v - q[i])) < 28;
};
