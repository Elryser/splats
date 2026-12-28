// What the team wins against each kind of team (1.9.5): by the parts the four in front had (who opens, who holds from afar), and by the
// weapons met. Scrims only; the page compares each line with the team's own average and says when it is too early to tell.
import type { TeamRow } from "../analyze/performance.ts";
import type { WeaponInfo } from "../analyze/composition.ts";
import { type Role, weaponRole } from "../analyze/roles.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import { winRate, type WinRate } from "../analyze/stats.ts";
import { put } from "../analyze/group.ts";

export type Facing = {
  n: number;
  all: WinRate;
  /** One line per kind of team in front, the most met first. */
  kinds: { id: string; wr: WinRate }[];
  /** The weapons met, main weapon by main weapon, the most met first. */
  weapons: { weaponId: string; weaponName: string; wr: WinRate }[];
};
/** Matches under which a kind or a weapon is not listed. */
const LEAST = 3;

/** The kinds a team belongs to: several at once. */
export function kindsOf(weaponIds: string[], info: WeaponInfo): string[] {
  const roles = weaponIds.map((w) => weaponRole(w, info));
  if (roles.length !== 4 || roles.some((r) => r === null)) return [];
  const n = (r: Role) => roles.filter((x) => x === r).length, out: string[] = [];
  out.push(n("back") === 0 ? "back0" : n("back") === 1 ? "back1" : "back2");
  if (n("aggro") >= 3) out.push("aggro3");
  else if (n("aggro") === 2) out.push("aggro2");
  else out.push("aggro1");
  if (n("support")) out.push("support");
  if (weaponIds.some((w) => info.get(weaponNumber(w) ?? -1)?.family === "Charger")) out.push("charger");
  return out;
}

export function facing(rows: TeamRow[], info: WeaponInfo): Facing {
  const by = new Map<string, TeamRow[]>();
  for (const r of rows) put(by, r.key, r);
  const games = [...by.values()].flatMap((l) => {
    const self = l.find((r) => r.isSelf), them = l.filter((r) => r.team === "other1");
    return self && (self.outcome === "win" || self.outcome === "loss") && self.rule !== "tricolor" && them.length === 4 ? [{ outcome: self.outcome, them }] : [];
  });
  const kinds = new Map<string, typeof games>(), weapons = new Map<number, { row: TeamRow; games: typeof games }>();
  for (const g of games) {
    for (const k of kindsOf(g.them.map((r) => r.weaponId), info)) put(kinds, k, g);
    // Two of them with the same weapon: one match all the same.
    for (const [n, row] of new Map(g.them.map((r) => [Math.floor((weaponNumber(r.weaponId) ?? -10) / 10), r]))) {
      if (n < 0) continue;
      const w = weapons.get(n) ?? { row, games: [] };
      w.games.push(g);
      weapons.set(n, w);
    }
  }
  return {
    n: games.length, all: winRate(games),
    kinds: [...kinds].map(([id, l]) => ({ id, wr: winRate(l) })).filter((x) => x.wr.n >= LEAST).sort((a, b) => b.wr.n - a.wr.n),
    weapons: [...weapons.values()].map((w) => ({ weaponId: w.row.weaponId, weaponName: w.row.weaponName, wr: winRate(w.games) })).filter((x) => x.wr.n >= LEAST).sort((a, b) => b.wr.n - a.wr.n),
  };
}
