// The notes of the last balance patch (1.9.4): Nintendo's page, once a day, kept with the game's own keys instead of its English names.
import type { Repo } from "../db/repo.ts";
import type { Keyed, KeyedNotes } from "../analyze/patch_for_me.ts";
import { englishNames } from "../lexicon/datamine.ts";
import { NOTES_URL, parseNotes } from "./patch_notes.ts";

export type Web = { text: (url: string) => Promise<string>; json: (url: string) => Promise<unknown> };
const DAY = 86400_000, SETTLING_DAYS = 10, LINE = 300;
const num = (v: string) => v.split(".").map(Number).reduce((a, x) => a * 100 + x, 0);
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, " ").trim();

export function storedNotes(repo: Repo): KeyedNotes | null {
  try {
    const n = JSON.parse(repo.getMeta("patchNotes") ?? "null");
    return typeof n?.version === "string" && Array.isArray(n.changes) ? n : null;
  } catch {
    return null;
  }
}

/** The notes when they are those of a patch not read before. */
export async function readPatchNotes(repo: Repo, web: Web, now = new Date()): Promise<KeyedNotes | null> {
  if (now.getTime() - Date.parse(repo.getMeta("patchNotesAt") ?? "1970-01-01") < DAY) return null;
  repo.setMeta("patchNotesAt", now.toISOString()); // a page that fails is not asked again before tomorrow
  const n = parseNotes(await web.text(NOTES_URL)).filter((x) => x.changes.length).sort((a, b) => num(b.version) - num(a.version))[0], had = storedNotes(repo);
  if (!n || (had && num(had.version) > num(n.version))) return null;
  const known = had?.version === n.version && had.changes.length === n.changes.length;
  // The tables of the game are published a day or two after a patch: a weapon it adds is looked for again.
  if (known && (had.changes.every((c) => c.keys.length) || now.getTime() - Date.parse(n.date) > SETTLING_DAYS * DAY)) return null;
  const keys = new Map<string, Keyed["keys"]>();
  for (const x of await englishNames(web.json)) keys.set(plain(x.name), [...keys.get(plain(x.name)) ?? [], { kind: x.kind as Keyed["keys"][number]["kind"], key: x.key }]);
  const notes: KeyedNotes = {
    version: n.version, date: n.date,
    changes: n.changes.slice(0, 200).map((c) => ({ names: c.names.slice(0, 12), lines: c.lines.slice(0, 12).map((l) => l.slice(0, LINE)), ...(c.points ? { points: c.points } : {}), keys: c.names.flatMap((x) => keys.get(plain(x)) ?? []) })),
  };
  repo.setMeta("patchNotes", JSON.stringify(notes));
  return had?.version === n.version ? null : notes;
}
