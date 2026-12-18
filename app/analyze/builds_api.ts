// What the Builds tab receives (1.3.20, ex-Lab), names in the app language.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { Filters } from "../types.ts";
import {
  abilityEffects,
  type Ability,
  type BuildMatch,
  buildCurve,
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

export type BuildsQuery = { weaponId?: string | null; view?: string | null; a?: string | null; b?: string | null; rule?: string | null; group?: string | null };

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
    // A and B: your two most played weapons until you pick (an empty a or b is a cleared pick).
    const a = q.a == null ? weapons[0]?.id ?? null : byWeapon.has(q.a) ? q.a : null;
    const b = q.b == null ? weapons.find((w) => w.id !== a)?.id ?? null : byWeapon.has(q.b) ? q.b : null;
    const A = a ? byWeapon.get(a) : null, B = b ? byWeapon.get(b) : null;
    return { view: "weapons", weapons, rows, picked: { a, b }, compare: A && B && a !== b ? { ...compareBuilds(A, B, [], []), diff: [] } : null, tags };
  }

  // The weapon asked for, even with no match under these filters (then shown as such, never swapped for another).
  const weaponId = q.weaponId || weapons[0]?.id || null;
  const rows: BuildMatch[] = weaponId ? byWeapon.get(weaponId) ?? [] : [];
  const played = repo.weaponCounts(f.accountId).find((w) => w.weaponId === weaponId);
  const weapon = weapons.find((w) => w.id === weaponId) ??
    (weaponId ? { id: weaponId, name: loc.name("weapon", weaponId, played?.weaponName ?? ""), img: loc.img("weapon", weaponId), n: 0 } : null);
  const missing = !!weaponId && rows.length === 0;
  const builds = buildRows(rows);
  const { clusters, byKey } = clusterBuilds(rows);
  const trial = currentTrial(rows);
  // The usual build (the most worn) and the one of your latest match with the weapon.
  const usualId = builds[0]?.id ?? null;
  const currentId = rows.length ? byKey.get(rows[rows.length - 1].key) ?? null : null;
  // A and B (1.3.24): pre-filled with the usual build against the one being tried (else the next most worn) until
  // you pick; an empty a or b is a pick you cleared and stays cleared.
  const known = (id: string | null | undefined) => id && builds.some((b) => b.id === id) ? id : null;
  const a = q.a == null ? usualId : known(q.a);
  const b = q.b == null ? (trial && trial.id !== a ? trial.id : builds.find((x) => x.id !== a)?.id ?? null) : known(q.b);
  const A = builds.find((x) => x.id === a), B = builds.find((x) => x.id === b);
  const rowsOf = (id: string) => clusters.find((c) => c.id === id)?.rows ?? [];
  const compare = A && B && A.id !== B.id ? compareBuilds(rowsOf(A.id), rowsOf(B.id), A.abilities, B.abilities) : null;

  // The other players of the weapon: their builds, and yours against the most worn one.
  const o = weaponId ? otherBuilds(repo.weaponOthers({ ...f, weaponId: undefined }, weaponId)) : { n: 0, groups: [] };
  const latest = rows.length ? clusters.find((c) => c.id === byKey.get(rows[rows.length - 1].key)) : undefined;
  const top = o.groups[0];
  const others = {
    n: o.n,
    mineId: latest ? topTwoId(latest.abilities) : null,
    groups: o.groups.slice(0, 5).map(({ rows: _r, ...g }) => ({ ...g, abilities: abs(g.abilities) })),
    vs: top ? Object.fromEntries(STATS.map((s) => [s, compareStat(rows, top.rows, s)])) : null,
    you: { ...Object.fromEntries(STATS.map((s) => [s, perMin(rows, s)])), wr: winRate(rows) },
  };

  // The curve under the band of builds: the page's mode decides what it measures (1.3.21).
  const curve = buildCurve(rows, byKey, { group: q.group, rule: q.rule });

  return {
    view: "builds",
    weapons, weapon, n: rows.length, missing,
    builds: builds.slice(0, 40).map((b) => ({
      ...b,
      abilities: abs(b.abilities),
      recent: b.recent.map((r) => ({ ...r, stageName: loc.name("stage", r.stageId, r.stageName) })),
    })),
    usualId, currentId, picked: { a: A?.id ?? null, b: B?.id ?? null },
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
    usualWins: t.usualWins, usualLosses: t.usualLosses,
  };
}
