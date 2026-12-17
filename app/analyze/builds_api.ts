// What the Builds tab receives (1.3.20, ex-Lab), names in the app language.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { Filters, Rule } from "../types.ts";
import {
  abilityEffects,
  type Ability,
  type BuildMatch,
  buildRows,
  clusterBuilds,
  compareBuilds,
  compareStat,
  currentTrial,
  otherBuilds,
  perMin,
  STATS,
  topTwoId,
  wrVerdict,
} from "./builds.ts";
import { tagLab } from "./lab.ts";
import { winRate } from "./stats.ts";

export type BuildsQuery = { weaponId?: string | null; view?: string | null; a?: string | null; b?: string | null; rule?: string | null };
const X_RULES: Rule[] = ["zones", "tower", "rainmaker", "clams"];

export function buildsPayload(repo: Repo, f: Filters, loc: Localizer, q: BuildsQuery) {
  const all = repo.buildMatches({ ...f, weaponId: undefined });
  const byWeapon = new Map<string, typeof all>();
  for (const r of all) {
    const list = byWeapon.get(r.weaponId);
    if (list) list.push(r);
    else byWeapon.set(r.weaponId, [r]);
  }
  const weapons = [...byWeapon].map(([id, rows]) => ({
    id, name: loc.name("weapon", id, rows[0].weaponName), img: loc.img("weapon", id), n: rows.length,
  })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const ab = (x: Ability) => ({ ...x, name: loc.name("power", x.key, x.name), img: loc.img("power", x.key) });
  const abs = (xs: Ability[]) => xs.map(ab);
  const tags = tagLab(all, repo.journal(f.accountId));

  if (q.view === "weapons") {
    const rows = weapons.map((w) => {
      const mine = byWeapon.get(w.id)!, rest = all.filter((r) => r.weaponId !== w.id);
      const wr = winRate(mine);
      return { ...w, wr, wrVerdict: wrVerdict(wr, winRate(rest)), stats: Object.fromEntries(STATS.map((s) => [s, compareStat(mine, rest, s)])) };
    });
    const A = q.a ? byWeapon.get(q.a) : null, B = q.b ? byWeapon.get(q.b) : null;
    return { view: "weapons", weapons, rows, compare: A && B ? { ...compareBuilds(A, B, [], []), diff: [] } : null, tags };
  }

  const weaponId = q.weaponId && byWeapon.has(q.weaponId) ? q.weaponId : weapons[0]?.id ?? null;
  const rows: BuildMatch[] = weaponId ? byWeapon.get(weaponId)! : [];
  const weapon = weapons.find((w) => w.id === weaponId) ?? null;
  const builds = buildRows(rows);
  const A = builds.find((b) => b.id === q.a), B = builds.find((b) => b.id === q.b);
  const { clusters, byKey } = clusterBuilds(rows);
  const rowsOf = (id: string) => clusters.find((c) => c.id === id)?.rows ?? [];
  const compare = A && B ? compareBuilds(rowsOf(A.id), rowsOf(B.id), A.abilities, B.abilities) : null;
  const trial = currentTrial(rows);

  // The other players of the weapon: their builds, and yours against the most worn one.
  const o = weaponId ? otherBuilds(repo.weaponOthers({ ...f, weaponId: undefined }, weaponId)) : { n: 0, groups: [] };
  const latest = rows.length ? clusters.find((c) => c.id === byKey.get(rows[rows.length - 1].key)) : undefined;
  const top = o.groups[0];
  const others = {
    n: o.n,
    mineId: latest ? topTwoId(latest.abilities) : null,
    groups: o.groups.slice(0, 5).map(({ rows: _r, ...g }) => ({ ...g, abilities: abs(g.abilities) })),
    vs: top ? Object.fromEntries(STATS.map((s) => [s, compareStat(rows, top.rows, s)])) : null,
    you: Object.fromEntries(STATS.map((s) => [s, perMin(rows, s)])),
  };

  // The XP curve: this weapon's X matches of one rule, each with its build.
  const xRows = rows.filter((r) => r.mode === "x" && (r.xpAfter ?? r.xpBefore) != null);
  const rules = X_RULES.filter((r) => xRows.some((x) => x.rule === r));
  const counts = (r: Rule) => xRows.filter((x) => x.rule === r).length;
  const rule = rules.includes(q.rule as Rule) ? q.rule as Rule : [...rules].sort((a, b) => counts(b) - counts(a))[0] ?? null;
  const curve = {
    rules, rule,
    points: rule ? xRows.filter((r) => r.rule === rule).map((r) => ({ key: r.key, at: r.playedAt, xp: (r.xpAfter ?? r.xpBefore)!, build: byKey.get(r.key) ?? null })) : [],
  };

  return {
    view: "builds",
    weapons, weapon, n: rows.length,
    builds: builds.slice(0, 40).map((b) => ({ ...b, abilities: abs(b.abilities) })),
    legend: clusters.map((c) => ({ id: c.id, n: c.n, abilities: abs(c.abilities) })),
    compare: compare ? { ...compare, diff: abs(compare.diff) } : null,
    trial: trial ? { ...trial, abilities: abs(trial.abilities), usual: abs(trial.usual), diff: abs(trial.diff) } : null,
    others,
    effects: abilityEffects(rows).map((e) => ({ ...e, name: loc.name("power", e.key, e.name), img: loc.img("power", e.key) })),
    curve,
    tags,
  };
}

/** The build being tried with the weapon of your latest match (home and session reminders), or null. */
export function trialNow(repo: Repo, accountId: string, loc: Localizer) {
  const last = repo.buildMatches({ accountId }).at(-1);
  if (!last) return null;
  const t = currentTrial(repo.buildMatches({ accountId, weaponId: last.weaponId }));
  if (!t) return null;
  const ab = (x: Ability) => ({ ...x, name: loc.name("power", x.key, x.name), img: loc.img("power", x.key) });
  return {
    weaponId: last.weaponId, weaponName: loc.name("weapon", last.weaponId, last.weaponName), weaponImg: loc.img("weapon", last.weaponId),
    n: t.n, target: t.target, since: t.since, wins: t.wins, losses: t.losses, diff: t.diff.map(ab), stats: t.stats,
  };
}
