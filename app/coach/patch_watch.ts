// New balance patch: noticed when the published game data gets a new version folder (checked once a day).
// The patch is added to Settings > Balance patches with its day, and an alert says so. Those released while SPLATS was off,
// or before it was installed, are added too (1.9.3). The names of the game are then read again (lexicon/datamine.ts).
import type { Repo } from "../db/repo.ts";
import { msg } from "./messages.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";
import { DEFAULT_PATCHES } from "../analyze/patches.ts";

const API = "https://api.github.com/repos/Leanny/splat3/contents/data/mush";
const COMMITS = "https://api.github.com/repos/Leanny/splat3/commits?path=data/mush/";
const DAY = 86400_000;

/** "1210" → "12.1.0": the last digit is the patch, the one before the minor version. */
export function versionOfFolder(name: string): string | null {
  if (!/^\d{3,5}$/.test(name)) return null;
  return `${Number(name.slice(0, -2))}.${name.at(-2)}.${name.at(-1)}`;
}

/** 12.1.0 changes the balance; 12.1.1 repairs something. */
const isPatch = (v: string) => v.endsWith(".0");
/** The day a version's folder was first published, a day or so after the update itself; null when it cannot be known. */
async function dayOf(folder: string, fetchJson: (url: string) => Promise<unknown>): Promise<string | null> {
  try {
    const l = await fetchJson(`${COMMITS}${folder}&per_page=100`), at = Array.isArray(l) ? l.at(-1)?.commit?.committer?.date : null;
    return typeof at === "string" && Number.isFinite(Date.parse(at)) ? at.slice(0, 10) : null;
  } catch {
    return null;
  }
}

const num = (v: string) => v.split(".").map(Number).reduce((a, x) => a * 100 + x, 0);

export async function checkNewPatch(
  repo: Repo,
  fetchJson: (url: string) => Promise<unknown>,
  addPatch: (p: { version: string; date: string }) => void,
  lang: AppLang,
  now = new Date(),
): Promise<Alert | null> {
  const lastCheck = Date.parse(repo.getMeta("patchCheckAt") ?? "");
  if (Number.isFinite(lastCheck) && now.getTime() - lastCheck < DAY) return null;
  const list = await fetchJson(API);
  repo.setMeta("patchCheckAt", now.toISOString());
  const versions = (Array.isArray(list) ? list : [])
    .filter((e) => e?.type === "dir").map((e) => ({ folder: String(e.name), v: versionOfFolder(String(e.name)) })).filter((x): x is { folder: string; v: string } => !!x.v)
    .sort((a, b) => num(a.v) - num(b.v));
  const latest = versions.at(-1)?.v;
  if (!latest) return null;
  const known = repo.getMeta("gameVersion");
  if (known && num(latest) <= num(known)) return null;
  repo.setMeta("gameVersion", latest);
  if (known) repo.setMeta("gameVersionAt", now.toISOString());
  // The first look: SPLATS comes with the patches of its day, the later ones are added in silence.
  const from = num(known ?? DEFAULT_PATCHES.at(-1)!.version);
  for (const x of versions.filter((x) => isPatch(x.v) && num(x.v) > from)) {
    const date = await dayOf(x.folder, fetchJson) ?? (known && x.v === latest ? now.toISOString().slice(0, 10) : null);
    if (date) addPatch({ version: x.v, date });
  }
  if (!known || !isPatch(latest)) return null;
  return { key: `patch:${latest}`, title: msg(lang, "patchTitle", { v: latest }), body: msg(lang, "patchBody") };
}
