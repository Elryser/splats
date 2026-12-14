// Players met in stored matches: search and a per-player record (with them / against them).
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { Outcome } from "../types.ts";
import { type WinRate, winRate } from "./stats.ts";
import { localizeRow, nameplateUrls } from "./localize_payload.ts";

export type PlayerSummary = {
  id: string;
  name: string;
  nameId: string | null;
  byname: string | null;
  encounters: number;
  with: number;
  against: number;
  lastSeen: string;
  nameplate: ReturnType<typeof nameplateUrls>;
};

const idOf = (h: { uid: string | null; name: string; nameId: string | null }) => h.uid ?? `n:${h.name}#${h.nameId ?? ""}`;

export function searchPlayers(repo: Repo, accountId: string, q: string, limit = 20): PlayerSummary[] {
  const text = q.trim();
  if (!text) return [];
  const pattern = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const groups = new Map<string, PlayerSummary>();
  for (const h of repo.searchPlayerRows(accountId, pattern)) {
    const id = idOf(h);
    let g = groups.get(id);
    if (!g) {
      if (groups.size >= limit) continue;
      g = {
        id, name: h.name, nameId: h.nameId, byname: h.byname, encounters: 0, with: 0, against: 0, lastSeen: h.playedAt,
        nameplate: nameplateUrls(h.nameplate),
      };
      groups.set(id, g);
    }
    g.encounters++;
    if (h.team === "mine") g.with++;
    else g.against++;
  }
  return [...groups.values()];
}

export type PlayerDetail = Omit<PlayerSummary, "with" | "against"> & {
  with: WinRate;
  against: WinRate;
  weapons: { id: string; name: string; img: string | null; n: number }[];
  matches: (ReturnType<typeof localizeRow> & { side: "with" | "against"; theirWeapon: string })[];
  lastCrown: { at: string; name: string; nameId: string | null } | null;
};

export function playerDetail(repo: Repo, accountId: string, id: string, loc: Localizer): PlayerDetail | null {
  const rows = repo.playerRows(accountId, id);
  if (!rows.length) return null;
  const latest = rows[0];
  const side = (team: string) => (team === "mine" ? "with" : "against") as "with" | "against";
  const asOutcome = (r: { outcome: string }) => ({ outcome: r.outcome as Outcome });
  const weapons = new Map<string, { id: string; name: string; img: string | null; n: number }>();
  for (const r of rows) {
    const w = weapons.get(r.weaponId) ??
      { id: r.weaponId, name: loc.name("weapon", r.weaponId, r.weaponName), img: loc.img("weapon", r.weaponId), n: 0 };
    w.n++;
    weapons.set(r.weaponId, w);
  }
  // 1.3.16: every match met together (the page shows them in pages), newest first.
  const crowned = rows.find((r) => r.crown); // newest first
  const byKey = new Map(rows.map((r) => [r.matchKey, r]));
  return {
    id,
    name: latest.name,
    nameId: latest.nameId,
    byname: loc.title(latest.byname),
    encounters: rows.length,
    lastSeen: latest.playedAt,
    nameplate: nameplateUrls(latest.nameplate),
    with: winRate(rows.filter((r) => r.team === "mine").map(asOutcome)),
    against: winRate(rows.filter((r) => r.team !== "mine").map(asOutcome)),
    weapons: [...weapons.values()].sort((a, b) => b.n - a.n),
    /** Their latest match with the top 500 crown (1.3.15). */
    lastCrown: crowned ? { at: crowned.playedAt, name: crowned.name, nameId: crowned.nameId } : null,
    matches: repo.matchRows(accountId, [...byKey.keys()]).map((m) => {
      const r = byKey.get(m.key)!;
      return { ...localizeRow(m, loc), side: side(r.team), theirWeapon: loc.name("weapon", r.weaponId, r.weaponName) };
    }),
  };
}

export function weaponList(repo: Repo, accountId: string, loc: Localizer) {
  return repo.weaponCounts(accountId).map((w) => ({
    id: w.weaponId,
    name: loc.name("weapon", w.weaponId, w.weaponName),
    img: loc.img("weapon", w.weaponId),
    n: w.n,
  }));
}
