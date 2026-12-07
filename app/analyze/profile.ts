// The profile page: what SplatNet says about the player (HistoryRecordQuery) plus what SPLATS tracked locally.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { currentX } from "./overview.ts";
import type { RankedRule, Trophies, XSeasonRank } from "../collect/records.ts";

const img = (key: string | null | undefined) => (key ? `/img/${key}` : null);

export type ProfileView = {
  name: string;
  nameId: string | null;
  byname: string | null;
  level: number | null;
  udemae: string | null;
  udemaeMax: string | null;
  /** Total wins in every mode (SplatNet's "Total de victoires"). */
  wins: number | null;
  trophies: { open: Trophies | null; challenge: Trophies | null } | null;
  badges: { count: number; items: { id: string; img: string | null; desc: string | null }[] };
  weaponPower: { measured: number | null; max: number | null } | null;
  xSeasons: XSeasonRank[];
  paint: number | null;
  since: string | null;
  icon: string | null;
  nameplate: { bg: string | null; text: string | null; badges: (string | null)[] } | null;
  rules: {
    rule: Rule;
    xpNow: number | null;
    /** The last X Power of the previous season when the rule has not been played this season yet. */
    xpLastSeason: number | null;
    xpMax: number | null;
    xpMaxSeason: string | null;
    xpMaxDate: string | null;
    rankNow: number | null;
    rankMax: number | null;
  }[];
  tracked: { matches: number; wins: number; losses: number; wr: WinRate };
  weapons: { id: string; name: string; img: string | null; matches: number; wr: WinRate }[];
  frequentWeapons: { id: string; name: string; img: string | null }[];
};

export function buildProfile(repo: Repo, accountId: string, loc: Localizer, now: Date): ProfileView | null {
  const a = repo.getAccount(accountId);
  if (!a) return null;
  const p = repo.getProfile(accountId);
  const rows = repo.allMatches({ accountId });
  const wr = winRate(rows);
  const rules = RANKED_RULES.map((rule) => {
    const cur = currentX(repo, accountId, rule, now);
    const max = p?.xMax?.[rule as RankedRule];
    return {
      rule,
      xpNow: cur.xp,
      xpLastSeason: cur.xp == null ? cur.lastSeason : null,
      xpMax: max?.power ?? null,
      xpMaxSeason: max?.season ?? null,
      xpMaxDate: p?.extras?.xMaxDates?.[rule as RankedRule] ?? null,
      rankNow: p?.extras?.xRankNow?.[rule as RankedRule] ?? null,
      rankMax: max?.rank ?? null,
    };
  });
  const byWeapon = new Map<string, MatchRow[]>();
  for (const r of rows) byWeapon.set(r.weaponId, [...(byWeapon.get(r.weaponId) ?? []), r]);
  const weapons = [...byWeapon.entries()]
    .map(([id, ms]) => ({
      id,
      name: loc.name("weapon", id, ms[0].weaponName),
      img: loc.img("weapon", id),
      matches: ms.length,
      wr: winRate(ms),
    }))
    .sort((x, y) => y.matches - x.matches)
    .slice(0, 5);
  return {
    name: a.name,
    nameId: a.nameId,
    byname: loc.title(a.byname),
    level: a.level,
    udemae: p?.udemae ?? null,
    udemaeMax: p?.udemaeMax ?? null,
    wins: p?.winCountTotal ?? null,
    trophies: p?.extras ? p.extras.trophies : null,
    badges: {
      count: p?.extras?.badges.length ?? 0,
      items: (p?.extras?.badges ?? []).map((b) => ({ id: b.id, img: img(b.img), desc: b.desc })),
    },
    weaponPower: p?.extras?.weaponPower ?? null,
    xSeasons: p?.extras?.xSeasons ?? [],
    paint: p?.paintPointTotal ?? null,
    since: p?.gameStartTime ?? null,
    icon: img(p?.iconUrl),
    nameplate: p?.nameplate ? { bg: img(p.nameplate.bg), text: p.nameplate.text, badges: p.nameplate.badges.map(img) } : null,
    rules,
    tracked: { matches: rows.length, wins: wr.wins, losses: wr.losses, wr },
    weapons,
    frequentWeapons: (p?.frequentWeapons ?? []).map((w) => ({
      id: w.id,
      name: loc.name("weapon", w.id, w.name),
      img: img(w.img) ?? loc.img("weapon", w.id),
    })),
  };
}
