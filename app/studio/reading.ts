// The match on screen, counted by itself (1.9.6). The live reading (film/live.ts) follows the game's source in OBS; when a match of the set ends, the
// studio has its winner, its score, its map, its mode and its eight players a few seconds later, whoever films: a player of the set, or a caster who only
// watches, whom SplatNet never tells anything. A match being played shows nothing before its end; the one a caster comments is followed as it goes, with
// the facts worth saying. Nothing leaves the PC, no picture is kept.
import type { App } from "../app.ts";
import type { Rule } from "../types.ts";
import type { Studio } from "./service.ts";
import type { Over } from "../film/live.ts";
import { weaponRole } from "../analyze/roles.ts";
import { nameOf } from "../film/names.ts";
import { dict, fill } from "../i18n_server.ts";
import { Localizer } from "../lexicon/localize.ts";
import { Above, dotsOf } from "../ui/js/vision/above.js";
import { left } from "../ui/js/vision/facts.js";
import { namesOf } from "../ui/js/vision/names.js";
import { stageIdOf } from "../ui/js/plans.js";
import { situations } from "../ui/js/vision/situations.js";
import { filmOfAny, ruleSeen } from "../ui/js/vision/watcher.js";
import { airLang, knownNames } from "./studio_api.ts";
import { cleanCard, currentGame, fillFromPicture, leftTeam, onMap, type Seen, type Show, type Side, turnRead, wonBy } from "./show.ts";

const PLANS = new URL("../ui/plans/", import.meta.url), json = async (f: string) => JSON.parse(await Deno.readTextFile(new URL(f, PLANS)));
/** The film of the match is looked at this often while it is commented. */
const TICK_MS = 1000;
/** Pictures read before the mode is believed. */
const RULE_ROWS = 40;
/** A fact goes on air by itself from this weight on, and not more often than this. */
const STRONG = 0.74, FACT_GAP_MS = 25_000, FACTS = 12;
const rest = () => new Promise<void>((ok) => setTimeout(ok));
const other = (s: Side): Side => (s === "a" ? "b" : "a");

export type Fact = { id: string; t: number; side: Side | null; text: string; weight: number; good: boolean };
type Four = { side: Side; weapons: ({ name: string; img: string | null } | null)[]; names: string[]; up: number; ready: number; left: number | null };
export type Match = { t: number; still: boolean; rule: Rule | null; stageName: string | null; four: [Four, Four]; sure: boolean };

export class Reading {
  /** The caster said that the two teams are the other way round, for the match on screen. */
  turned = false;
  /** A match that is over, and nobody can tell from the picture who won it. */
  asked: { seen: Seen; first: Side } | null = null;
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
  /** The stage may be on the picture, whole and from above. */
  async wide(px: Uint8ClampedArray, when: "start" | "end") {
    if (!this.wanted || this.looking) return;
    if (when === "start" && this.started) {
      this.ground = new Above(rest);
      this.started = false;
    }
    const g = this.ground;
    if (g.no) return;
    this.looking = true;
    try {
      if (!(await g.see(px, await this.stages(), when)) || g !== this.ground) return;
      const acc = this.app.accountId, s = this.show(), stageId = stageIdOf(g.no!);
      if (!acc || !s) return;
      if (when === "start") {
        const i = currentGame(s);
        if (i !== null) this.studio.write(acc, onMap(s, i, { rule: null, stageId }));
      } else if (this.asked) this.asked.seen.stageId ??= stageId;
      else {
        // Behind the result: the map that has just been counted.
        const i = s.games.findLastIndex((x) => x.read);
        if (i >= 0 && !s.games[i].stageId) this.studio.write(acc, onMap(s, i, { rule: null, stageId }));
      }
    } finally {
      this.looking = false;
    }
  }

  /** A match starts on screen. */
  begin() {
    this.started = true;
    this.turned = false;
    this.asked = null;
    this.facts = [];
    this.said.clear();
    const s = this.show();
    if (!s?.onAir || s.kind !== "set" || !this.app.accountId) return;
    // The game is back on: so is its scene, when the studio changes scenes by itself.
    if (s.look.auto && s.look.autoScene && (s.scene === "between" || s.scene === "teams")) this.studio.scene(this.app.accountId, "live", new Date()).catch((e) => this.app.log.warn("the studio did not follow the match", e));
    if (this.casting()) this.follow();
  }
  /** While somebody comments, the match is followed second after second. */
  follow(): true {
    if (this.timer !== null) return true;
    this.timer = setInterval(() => {
      if (!this.casting()) return this.stop();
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

  private names(tags: Parameters<typeof nameOf>[1][]) {
    const known = this.app.repo.namePics();
    return tags.map((x) => nameOf(known, x) ?? "");
  }
  private known = (s: Show) => knownNames(this.app, this.app.accountId!, s);

  async tick() {
    const acc = this.app.accountId, live = this.app.live.live, s = this.show(), m = live.sofar(), v = live.view();
    if (!acc || !s || !m || v.mode !== "watch") return void (this.match = null);
    const loc = new Localizer(this.app.repo.lexicon(), this.app.settings().lang), info = this.app.repo.weaponInfo(), guns = v.weapons, made = filmOfAny({ ...m.raw, eyes: null }, { turf: m.turf, guns, art: await this.app.live.pictures() });
    if (!made) return;
    const rule = m.raw.to - m.raw.from > RULE_ROWS * 0.23 ? ruleSeen(m.raw) as Rule | null : null, names = this.names(m.cards.names(null)), i = currentGame(s);
    const players = guns.map((weaponId, place) => ({ place, name: names[place], weaponId })), first = this.first(s, { players: players as Seen["players"] }, this.known(s)), side = (k: 0 | 1) => (k ? other(first.side) : first.side);
    // The line is the same in two modes: what was planned decides, until a goal is seen.
    const now = i === null ? null : s.games[i], sureRule = rule === "tower" && now?.rule === "rainmaker" ? null : rule;
    if (i !== null && now && sureRule && !now.rule && s.look.auto) this.studio.write(acc, onMap(s, i, { rule: sureRule, stageId: null }));
    const weapon = (id: string | null) => (id ? { name: loc.name("weapon", id, ""), img: loc.img("weapon", id) } : null), stageId = this.ground.no ? stageIdOf(this.ground.no) : now?.stageId ?? null;
    const four = ([0, 1] as const).map((k): Four => {
      const at = [0, 1, 2, 3].map((n) => k * 4 + n);
      return { side: side(k), weapons: at.map((p) => weapon(guns[p])), names: at.map((p) => names[p]), up: at.filter((p) => !v.places[p].down).length, ready: at.filter((p) => v.places[p].ready && !v.places[p].down).length, left: v.counts[k] };
    });
    this.match = { t: v.t, still: v.still, rule: rule === "tower" && now?.rule === "rainmaker" ? "rainmaker" : rule, stageName: stageId ? loc.name("stage", stageId, "") || null : null, four: four as [Four, Four], sure: first.sure };
    const air = new Localizer(this.app.repo.lexicon(), airLang(this.app, s)), words = dict(air.lang).sit as Record<string, string>, team = (k: Side) => s[k].name || dict(air.lang).studio[k === "a" ? "teamA" : "teamB"];
    const facts = situations(made.film, { live: true, rule, roles: guns.map((id) => (id ? weaponRole(id, info) : null)) }).filter((x) => x.weight >= 0.42).map((x): Fact => {
      const of = x.side === null ? null : side(x.side as 0 | 1), who = x.k === null ? "" : names[x.k] || (guns[x.k] ? air.name("weapon", guns[x.k]!, "") : ""), one = words[`${x.id}One`];
      const text = fill(x.v.n === 1 && one ? one : words[x.id] ?? "", { ...x.v, name: who });
      return { id: `f:${x.id}${x.side ?? ""}${Math.round(x.t)}`, t: x.known, side: of, text: of ? `${team(of)}${air.lang.startsWith("fr") ? " : " : air.lang.startsWith("ja") || air.lang.startsWith("zh") ? "：" : ": "}${text}` : text, weight: x.weight, good: x.good };
    }).sort((a, b) => b.t - a.t);
    this.facts = facts.slice(0, FACTS);
    this.onAir(acc, s, facts);
  }
  /** The strongest facts go on air by themselves, when the caster wants it: one at a time, never over a card they chose. */
  private onAir(acc: string, s: Show, facts: Fact[]) {
    const fresh = facts.filter((f) => !this.said.has(f.id)), now = Date.now();
    for (const f of fresh) this.said.add(f.id);
    const f = fresh.filter((x) => x.weight >= STRONG).sort((a, b) => b.weight - a.weight)[0], busy = s.card && (!s.card.until || Date.parse(s.card.until) > now);
    if (!f || !s.look.facts || s.scene !== "live" || busy || now - this.saidAt < FACT_GAP_MS) return;
    this.saidAt = now;
    this.studio.write(acc, { ...s, card: cleanCard({ id: f.id, value: "", text: f.text }, new Date(now + s.look.cardSec * 1000).toISOString()) });
    Deno.unrefTimer(setTimeout(() => this.studio.tell(), s.look.cardSec * 1000 + 60));
  }

  /** A match has ended on screen. */
  async over(m: Over) {
    this.stop();
    const acc = this.app.accountId, s = this.show();
    if (!acc || !s || !this.wanted || s.scene !== "live") return;
    const art = await this.app.live.pictures(), like = await this.app.live.live.likes(m.raw), guns = like.map((l) => bestOf(l)), made = filmOfAny(m.raw, { turf: m.turf, guns, art });
    if (!made) return;
    const { film, len, who, L } = made, loc = new Localizer(this.app.repo.lexicon(), this.app.settings().lang), tags = namesOf({ cards: m.cards, words: m.commented ? [] : m.words }, { kills: film.eyes?.kills ?? [], who: m.commented ? null : who, L }).tags, names = this.names(tags);
    const counts: Seen["left"] = m.turf ? [null, null] : [left(film, 0, len) ?? (m.raw.kind ? 100 : null), left(film, 1, len) ?? (m.raw.kind ? 100 : null)], i = currentGame(s), planned = i === null ? null : s.games[i].rule, rule = ruleSeen(m.raw) as Rule | null;
    const seen: Seen = {
      at: new Date(m.endedAt).toISOString(), rule: rule === "tower" && planned === "rainmaker" ? "rainmaker" : rule, stageId: this.ground.no ? stageIdOf(this.ground.no) : null, sec: Math.round(len), left: counts, winner: wonBy(counts),
      // Of your own match, SplatNet says more in a moment.
      players: !m.commented ? [] : guns.map((weaponId, place) => ({ place, name: names[place] || loc.name("weapon", weaponId ?? "", ""), weaponId, weaponName: loc.name("weapon", weaponId ?? "", ""), deaths: film.down[place].length, specials: film.ready[place].length })),
    };
    const first = this.first(s, { players: guns.map((weaponId, place) => ({ place, name: names[place], weaponId })) as Seen["players"] }, this.known(s)).side;
    if (seen.winner === null) {
      // Of your own match, SplatNet will say it.
      if (!m.commented) return;
      this.asked = { seen, first };
      return this.studio.tell();
    }
    await this.count(acc, s, seen, first);
  }
  private async count(acc: string, s: Show, seen: Seen, first: Side) {
    const next = fillFromPicture(s, seen, first);
    this.asked = null;
    if (!next) return this.studio.tell();
    this.studio.write(acc, next);
    if (next.look.autoScene && next.scene === "live") await this.studio.scene(acc, "between", new Date());
  }

  /** The caster answers: that team won the match that has just ended. */
  async answer(side: Side) {
    const acc = this.app.accountId, s = this.show(), a = this.asked;
    if (acc && s && a) await this.count(acc, s, { ...a.seen, winner: side === a.first ? 0 : 1 }, a.first);
  }
  skip() {
    this.asked = null;
    this.studio.tell();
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
    const s = this.show(), live = this.app.live, i = s ? s.games.findLastIndex((g) => g.read) : -1;
    return {
      on: live.prefs().on, obs: live.link.state, mode: live.live.mode, casting: this.casting(), match: this.match, facts: this.facts,
      asked: this.asked ? { left: this.asked.seen.left, sec: this.asked.seen.sec } : null, last: s && i >= 0 ? { n: i + 1, winner: s.games[i].winner, a: s.games[i].a, b: s.games[i].b, ko: s.games[i].ko, sec: s.games[i].sec } : null,
    };
  }
}
/** The weapon an icon looks like the most, when it does. */
const bestOf = (l: Record<string, number> | null) => {
  const [id, v] = l ? Object.entries(l).reduce((x, y) => (y[1] > x[1] ? y : x), ["", 0] as [string, number]) : ["", 0];
  return v >= 0.5 ? id : null;
};
