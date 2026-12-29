// Somebody met again (1.9.8): the banners before a match say who plays, and the player's own matches say what is known of them.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";

/** `n` matches with them, `mates` of them in the same team; how these ended for the player; the weapon they had the most; when it was last. */
export type Met = { uid: string | null; n: number; mates: number; won: number; lost: number; weapon: { name: string; img: string | null } | null; at: string };
/** That many people of the same name, and nobody can say which one it is. */
const TOO_MANY = 3;

/** @param names of the eight, empty where nobody knows */
export function metBefore(repo: Repo, acc: string, names: string[], loc: Localizer): (Met | null)[] {
  const all = repo.metAs(acc, [...new Set(names.filter(Boolean))]);
  return names.map((name) => {
    if (!name) return null;
    const by = new Map<string, typeof all>();
    for (const r of all) if (r.name === name) by.set(r.uid ?? "", [...(by.get(r.uid ?? "") ?? []), r]);
    if (!by.size || by.size >= TOO_MANY) return null;
    // Two of the same name: the one met the most.
    const [uid, l] = [...by].sort((a, b) => b[1].length - a[1].length)[0], guns = new Map<string, number>();
    for (const r of l) guns.set(r.weaponId, (guns.get(r.weaponId) ?? 0) + 1);
    const gun = [...guns].sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      uid: uid || null, n: l.length, mates: l.filter((r) => r.mate).length, won: l.filter((r) => r.outcome === "win").length, lost: l.filter((r) => r.outcome === "loss").length,
      weapon: gun ? { name: loc.name("weapon", gun, ""), img: loc.img("weapon", gun) } : null, at: l[0].at,
    };
  });
}
