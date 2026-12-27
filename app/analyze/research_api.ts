// Server side of the 1.2 additions players asked for: Best Nine, solo vs duo in X, and friends.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { RawFriend } from "../collect/records.ts";
import { addNineSnapshot, bestNine, type NineSnapshot } from "./best_nine.ts";
import { cleanDuel, type Duel, DUEL_MATCHES, duelState, eligible } from "./duo_duel.ts";
import { DUO_FROM, duoSplit } from "./duo.ts";
import { friendRecords } from "./friends.ts";
import { seasonOf } from "./seasons.ts";
import { weaponRows } from "./weapon_records.ts";

const nineKey = (accountId: string) => `bestNine:${accountId}`;
export const friendNamesKey = (accountId: string) => `friendNames:${accountId}`;

/** Best Nine of the current season, with its daily history (today's total is recorded on each call). */
export function bestNineOf(repo: Repo, accountId: string, loc: Localizer, now = new Date()) {
  const { records } = weaponRows(repo, accountId, loc, now);
  const b = bestNine(records.map((r) => ({ id: r.id, name: r.name, power: r.powerMax ?? r.powerNow })));
  const byId = new Map(records.map((r) => [r.id, r]));
  const season = seasonOf(now).id;
  let st: { season: string; snaps: NineSnapshot[] } = { season, snaps: [] };
  try {
    const v = JSON.parse(repo.getMeta(nineKey(accountId)) ?? "null");
    if (v?.season === season && Array.isArray(v.snaps)) st = v;
  } catch { /* corrupt: start over */ }
  if (b.total != null) {
    st.snaps = addNineSnapshot(st.snaps, now.toISOString().slice(0, 10), b.total);
    repo.setMeta(nineKey(accountId), JSON.stringify(st));
  }
  const withImg = <T extends { id: string }>(w: T) => ({ ...w, img: byId.get(w.id)?.img ?? null, from: byId.get(w.id)?.powerFrom ?? null });
  return { ...b, nine: b.nine.map(withImg), next: b.next ? withImg(b.next) : null, history: st.snaps };
}

export function storedFriendNames(repo: Repo, accountId: string): string[] {
  try {
    const v = JSON.parse(repo.getMeta(friendNamesKey(accountId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** X since the duo trial: solo against duo, and the partners. */
export function duoOf(repo: Repo, accountId: string) {
  const rows = repo.teamRows({ accountId, modes: ["x"], from: DUO_FROM });
  const matches = repo.allMatches({ accountId, modes: ["x"], from: DUO_FROM });
  const friends = storedFriendNames(repo, accountId), last = readDuels(repo, accountId).at(-1);
  return { since: DUO_FROM, ...duoSplit(rows, matches, friends), duel: last ? duelState(rows, last, friends) : null, rivals: eligible(rows, friends).slice(0, 4) };
}

const duelKey = (acc: string) => `duoDuels:${acc}`;
function readDuels(repo: Repo, acc: string): Duel[] {
  try {
    const l = JSON.parse(repo.getMeta(duelKey(acc)) ?? "[]");
    return Array.isArray(l) ? l.filter((d) => typeof d?.partner === "string" && typeof d.from === "string") : [];
  } catch {
    return [];
  }
}

/** 1.9.4: a duel for two begins now (the one before it stops), or the last one is put away. */
export function setDuel(repo: Repo, accountId: string, raw: Record<string, unknown>, now = new Date()): boolean {
  const l = readDuels(repo, accountId), d = cleanDuel(raw);
  if (raw.stop === true) return repo.setMeta(duelKey(accountId), JSON.stringify(l.slice(0, -1))), true;
  const p = d && eligible(repo.teamRows({ accountId, modes: ["x"], from: DUO_FROM }), storedFriendNames(repo, accountId)).find((x) => x.id === d.partner && !x.need);
  if (!d || !p) return false;
  repo.setMeta(duelKey(accountId), JSON.stringify([...l, { id: now.getTime().toString(36), partner: p.id, name: p.name, what: d.what, from: now.toISOString(), n: DUEL_MATCHES }].slice(-20)));
  return true;
}

const STATE_ORDER: Record<RawFriend["state"], number> = { playing: 0, matching: 1, coop: 2, tableturf: 3, online: 4, offline: 5 };

/** The friend list with your record beside each friend; online friends first. */
export function friendsWithRecords(repo: Repo, accountId: string, friends: RawFriend[]) {
  const rec = friendRecords(repo.teamRows({ accountId }), friends.map((f) => f.name));
  return friends.map((f) => ({ ...f, record: rec.get(f.name) ?? null }))
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name));
}
