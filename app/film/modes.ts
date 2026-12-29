// The names of the modes as the game writes them before a match (1.9.8), learned on this PC: the first time a mode is played on the picture, its counters say which one it is; the next
// time its name is enough, in whatever language it was seen. A few hundred bytes for each, and nothing of the game's letters comes with SPLATS.
import type { Repo } from "../db/repo.ts";
import type { Rule } from "../types.ts";
import { MODE_CELLS, SAME_MODE, sameMode } from "../ui/js/vision/mode_name.js";

const KEY = "modeNames", RULES: Rule[] = ["turf", "zones", "tower", "rainmaker", "clams"];
/** Languages kept for each mode: the player's own, and those of the streams they watch. */
const EACH = 4;
type Known = { rule: Rule; look: string; n: number };
/** What a page may send: exactly that many cells. */
export const cleanLook = (v: unknown): string | null => (typeof v === "string" && v.length === 4 * Math.ceil(Math.ceil(MODE_CELLS / 4) / 3) && /^[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null);
export const cleanRule = (v: unknown): Rule | null => (RULES.includes(v as Rule) ? v as Rule : null);

function known(repo: Repo): Known[] {
  try {
    const l = JSON.parse(repo.getMeta(KEY) ?? "[]");
    return Array.isArray(l) ? l.filter((x) => cleanLook(x?.look) && cleanRule(x?.rule) && x.n > 0) : [];
  } catch {
    return [];
  }
}
/** Which mode that name is the one of; null when it was never seen. */
export function modeSaid(repo: Repo, look: string | null): Rule | null {
  if (!look) return null;
  const best = known(repo).map((x) => ({ rule: x.rule, v: sameMode(x.look, look) })).sort((a, b) => b.v - a.v)[0];
  return best && best.v >= SAME_MODE ? best.rule : null;
}
/** The counters of the match have said which mode that name was. */
export function learnMode(repo: Repo, look: string | null, rule: Rule | null) {
  if (!look || !rule) return;
  const l = known(repo), near = l.map((x) => ({ x, v: sameMode(x.look, look) })).filter((y) => y.v >= SAME_MODE).sort((a, b) => b.v - a.v)[0]?.x;
  if (near) near.n += near.rule === rule ? (near.n < 9 ? 1 : 0) : -1;
  // Learned wrong once, it goes away as soon as the counters disagree as many times.
  if (!near || near.n <= 0) l.push({ rule, look, n: 1 });
  const by = new Map<Rule, Known[]>();
  for (const x of l.filter((x) => x.n > 0)) by.set(x.rule, [...(by.get(x.rule) ?? []), x]);
  repo.setMeta(KEY, JSON.stringify([...by.values()].flatMap((g) => g.sort((a, b) => b.n - a.n).slice(0, EACH))));
}
