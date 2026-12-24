// What the bot remembers of each server (1.9.3): the messages it keeps up to date, the scrims, the answers, what was already
// posted. In SPLATS's database, never on Discord nor anywhere else.
import type { Repo } from "../db/repo.ts";

export type Scrim = {
  id: string;
  at: string;
  format: string;
  vs: string;
  /** The opponent as SPLATS knows it from your private battles: for its sheet. */
  opp: string | null;
  /** Whose it is, when the server has several rosters; who planned it, when a captain did. */
  roster?: string | null;
  by?: string;
  note: string;
  weekly: boolean;
  channel: string;
  message: string | null;
  event: string | null;
  yes: string[];
  maybe: string[];
  no: string[];
  /** Reminders already sent, in minutes before; `short`: the word of the day before; `sheet`: the opponent's sheet. */
  told: string[];
  status: "planned" | "done" | "cancelled";
  result: { a: number; b: number } | null;
  /** The set SPLATS recognised, its matches, and the replay codes its message has: the others come later. */
  set?: { id: string; keys: string[]; codes: string; at: string };
};
/** A poll that was posted. `answers`: with the number Discord gave each one, and its hour for the week's; `votes`: who chose what. */
export type Poll = {
  id: string;
  plan: string;
  roster?: string | null;
  name: string;
  kind: "week" | "own";
  question: string;
  answers: { n: number; text: string; at: string | null }[];
  multi: boolean;
  channel: string;
  message: string;
  role: string;
  need: number;
  nudge: number;
  at: string;
  until: string;
  votes: Record<string, string[]>;
  closed: boolean;
  nudged: boolean;
  /** The word that follows it, and what it said. */
  news: string | null;
  said: string;
};
export type Line = { at: string; what: string; channel: string; ok: boolean; why?: string; n?: number };
export type ServerState = {
  /** Since when each part is on: nothing older is posted. */
  since: Record<string, string>;
  live: { session: string; channel: string; message: string } | null;
  rot: { channel: string; message: string; hash: string } | null;
  pings: { key: string; channel: string; message: string; until: string }[];
  /** The last sessions, sets, weeks... already posted. */
  done: string[];
  scrims: Scrim[];
  polls: Poll[];
  /** For each poll prepared: since when it is on, and when it last left. */
  plans: Record<string, { armed: string; sent: string | null }>;
  /** Results posted lately: written again when a replay code comes. */
  sets: { id: string; keys: string[]; channel: string; message: string; codes: string; at: string }[];
  /** Roles given by a menu: menu → role → members. */
  given: Record<string, Record<string, string[]>>;
  /** The last moment the bot was there to see who came in. */
  seen: string | null;
  /** Names of the members who answered: Discord only gives numbers. */
  people: Record<string, string>;
  /** What was sent as commands: not sent again when nothing changed. */
  commands: string;
  log: Line[];
};
const MOST_DONE = 200, MOST_LOG = 60, MOST_PEOPLE = 300, KEPT_SCRIMS = 40, KEPT_POLLS = 60, MOST_SETS = 12;
export const emptyState = (): ServerState => ({ since: {}, live: null, rot: null, pings: [], done: [], scrims: [], polls: [], plans: {}, sets: [], given: {}, seen: null, people: {}, commands: "", log: [] });
const stateKey = (server: string) => `botState:${server}`, setKey = (server: string) => `botServer:${server}`;

export function readState(repo: Repo, server: string): ServerState {
  try {
    return { ...emptyState(), ...JSON.parse(repo.getMeta(stateKey(server)) ?? "{}") };
  } catch {
    return emptyState();
  }
}
export function saveState(repo: Repo, server: string, s: ServerState): void {
  const people = Object.entries(s.people);
  repo.setMeta(stateKey(server), JSON.stringify({
    ...s, done: s.done.slice(-MOST_DONE), log: s.log.slice(-MOST_LOG), people: Object.fromEntries(people.slice(-MOST_PEOPLE)),
    scrims: [...s.scrims].sort((a, b) => a.at.localeCompare(b.at)).slice(-KEPT_SCRIMS), polls: s.polls.slice(-KEPT_POLLS), sets: s.sets.slice(-MOST_SETS),
  }));
}
export function readRaw(repo: Repo, server: string): unknown {
  try {
    return JSON.parse(repo.getMeta(setKey(server)) ?? "{}");
  } catch {
    return {};
  }
}
export const saveRaw = (repo: Repo, server: string, v: unknown) => repo.setMeta(setKey(server), JSON.stringify(v));
export function forgetServers(repo: Repo): void {
  for (const p of ["botState:", "botServer:"]) for (const k of repo.metaByPrefix(p).keys()) repo.deleteMeta(p + k);
}
