// The match on the picture, as far as it was read (1.9.7): its film so far, who the eight are and what is going on. The page of the live reading and the
// studio both show it. One of the player's own matches has its eight players at once, with what SplatNet says of them; of anybody else's, only what the
// picture tells. Nothing at all of a match being played.
import type { App } from "../app.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { Seat } from "../db/repo.ts";
import type { LiveState, Raw } from "./live.ts";
import type { Cards, Pic } from "../ui/js/vision/names.js";
import type { Film } from "../ui/js/vision/facts.js";
import { weaponRole } from "../analyze/roles.ts";
import { whoIs } from "./names.ts";
import { learnMode } from "./modes.ts";
import { likeness } from "../ui/js/vision/icons.js";
import { lengthOf, settle } from "../ui/js/vision/settle.js";
import { situations } from "../ui/js/vision/situations.js";
import { filmOfAny, ruleSeen } from "../ui/js/vision/watcher.js";

/** The film is made again this often at most. */
const FILM_MS = 900, PLACES = [0, 1, 2, 3, 4, 5, 6, 7];
export type Stats = { kills: number | null; assists: number | null; deaths: number | null; specials: number | null };
export type Scene = {
  /** Another number when anything of it has changed. */
  n: number; key: string | null; L: number; turf: boolean; rule: Rule | null; film: Film; list: ReturnType<typeof situations>;
  /** For each of the eight places: the weapon, the name, the name as the game writes it, and the numbers of SplatNet. */
  weapons: (string | null)[]; names: string[]; tags: (Pic | null)[]; stats: (Stats | null)[];
  /** Of one of the player's own matches: which place is theirs, and the stage. */
  me: number | null; stageId: string | null;
};
type Watch = Extract<LiveState, { mode: "watch" }>;

export class Scenes {
  private made: Scene | null = null;
  private of: unknown = null;
  private at = -1e9;
  private n = 0;
  constructor(private app: App) {}

  /** What is on the picture, null when nothing is being watched. */
  async now(): Promise<Scene | null> {
    const live = this.app.live.live, v = live.view();
    if (v.mode !== "watch") return this.made = null;
    const t = performance.now(), same = this.of === live.match;
    if (this.made && same && t - this.at < FILM_MS && this.made.key === v.key) return this.made;
    const m = live.sofar();
    if (!m) return same ? this.made : this.made = null;
    this.at = t;
    this.of = live.match;
    const acc = this.app.accountId, row = v.key && acc ? this.app.repo.matchRows(acc, [v.key])[0] : null, art = await this.app.live.pictures();
    const next = row ? this.known(acc!, row, m.raw, art, v) : this.anyone(m, v, art);
    // Meanwhile the picture may have gone on to something else.
    if (!next || live.view().mode !== "watch" || this.of !== live.match) return this.made;
    return this.made = { ...next, n: ++this.n };
  }

  private roles(weapons: (string | null)[]) {
    const info = this.app.repo.weaponInfo();
    return weapons.map((id) => (id ? weaponRole(id, info) : null));
  }

  /** One of the player's: SplatNet knows the eight, their icons only say which place is whose. */
  private known(acc: string, m: MatchRow, raw: Raw, art: Map<string, Float32Array>, v: Watch): Omit<Scene, "n"> | null {
    const seats = this.app.repo.seats(acc, m.key), L = lengthOf(m.rule), ids = [...new Set(seats.map((s) => s.weaponId))];
    const like = raw.art.map((a, k) => (a && raw.ink[k < 4 ? 0 : 1] ? new Map(ids.flatMap((id) => (art.has(id) ? [[id, likeness(a.px, raw.ink[k < 4 ? 0 : 1], art.get(id)!)] as const] : []))) : null));
    // Whose four are on the left: the ones their icons look like. The places stay those of the picture.
    const four = (from: number, mine: boolean) => [0, 1, 2, 3].reduce((n, i) => n + Math.max(0, ...seats.filter((s) => (s.team === "mine") === mine).map((s) => like[from + i]?.get(s.weaponId) ?? 0)), 0);
    const left = four(0, true) + four(4, false) >= four(0, false) + four(4, true);
    const players = seats.map((s) => ({ ord: s.ord, team: (s.team === "mine") === left ? "us" : "them", deaths: s.deaths, kills: s.kills, isSelf: s.isSelf, weaponId: s.weaponId }));
    const film = settle({ ...raw, eyes: undefined }, { rule: m.rule, duration: Math.max(20, raw.to + L), players }, (k: number, p: { weaponId: string }) => like[k]?.get(p.weaponId) ?? null) as Film | null;
    if (!film) return this.anyone({ raw, turf: m.rule === "turf", cards: null }, v, art);
    const at = film.who.map((ord): Seat | null => seats.find((s) => s.ord === ord) ?? null), weapons = at.map((s) => s?.weaponId ?? null);
    const me = at.findIndex((s) => s?.isSelf);
    return {
      key: m.key, L, turf: m.rule === "turf", rule: m.rule, stageId: m.stageId, film: { ...film, who: PLACES }, list: situations(film, { live: true, rule: m.rule, roles: this.roles(weapons) }), weapons, names: at.map((s) => s?.name ?? ""), tags: Array(8).fill(null),
      stats: at.map((s) => (s ? { kills: s.kills, assists: s.assists, deaths: s.deaths, specials: s.specials } : null)), me: me < 0 ? null : me,
    };
  }
  /** Whose names these are: asked again only when there is something new to read. */
  who(tags: (Pic | null)[]): string[] {
    const key = tags.map((x) => (x ? `${x.w}${x.px}` : "")).join();
    if (this.called.key !== key) this.called = { key, names: whoIs(this.app.repo, tags) };
    return this.called.names;
  }
  /** The match whose mode has taught how its name is written. */
  private taught: unknown = null;
  private called = { key: "", names: Array(8).fill("") as string[] };
  /** Anybody's: the weapons told by their icons, the names by the banners before the match (1.9.8), or by the map when it was opened. */
  private anyone(m: { raw: Raw; turf: boolean; cards: Cards | null }, v: Watch, art: Map<string, Float32Array>): Omit<Scene, "n"> | null {
    const made = filmOfAny({ ...m.raw, eyes: null }, { turf: m.turf, guns: v.weapons, art });
    if (!made) return null;
    const rule = ruleSeen(m.raw) as Rule | null;
    if (rule && this.taught !== this.of) {
      this.taught = this.of;
      learnMode(this.app.repo, m.cards?.mode ?? null, rule);
    }
    const tags = (m.cards?.names(null) ?? Array(8).fill(null)) as (Pic | null)[];
    return {
      key: null, L: made.L, turf: m.turf, rule, film: made.film, list: situations(made.film, { live: true, rule, roles: this.roles(v.weapons) }), weapons: v.weapons, names: this.who(tags), tags,
      stats: Array(8).fill(null), me: null, stageId: this.app.studio.reading.stageId,
    };
  }
}
