// New balance patch: noticed when the published game data gets a new version folder (checked once a day).
// The patch is added to Settings > Balance patches with the day it was seen, and an alert says so.
import type { Repo } from "../db/repo.ts";
import type { AppLang } from "../lang.ts";
import type { Alert } from "./stoploss.ts";

const API = "https://api.github.com/repos/Leanny/splat3/contents/data/mush";
const DAY = 86400_000;

/** "1210" → "12.1.0": the last digit is the patch, the one before the minor version. */
export function versionOfFolder(name: string): string | null {
  if (!/^\d{3,5}$/.test(name)) return null;
  return `${Number(name.slice(0, -2))}.${name.at(-2)}.${name.at(-1)}`;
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
    .filter((e) => e?.type === "dir").map((e) => versionOfFolder(String(e.name))).filter((v): v is string => !!v)
    .sort((a, b) => num(a) - num(b));
  const latest = versions.at(-1);
  if (!latest) return null;
  const known = repo.getMeta("gameVersion");
  repo.setMeta("gameVersion", latest);
  if (!known || num(latest) <= num(known)) return null; // first look: only remember
  addPatch({ version: latest, date: now.toISOString().slice(0, 10) });
  return lang === "fr"
    ? { key: `patch:${latest}`, title: `Nouveau patch : ${latest}`, body: "Ajouté aux patchs d'équilibrage : tes stats peuvent être coupées avant et après dans Analyse." }
    : { key: `patch:${latest}`, title: `New patch: ${latest}`, body: "Added to the balance patches: split your stats before and after it in Analysis." };
}
