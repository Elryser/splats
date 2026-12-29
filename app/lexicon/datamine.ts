// Names of weapons, subs, specials, abilities, gear and brands in the app language, for every item of the
// game, from the Splatoon 3 data tables published in the Leanny/splat3 repository. SplatNet only gives
// names in the language a match was fetched in; these fill the other language.
// Keys follow SplatNet: base64 "Weapon-<Id>" ids, and sha256 of the internal name for image-keyed items.
import type { Repo } from "../db/repo.ts";
import { type AppLang, DATAMINE_FILES } from "../lang.ts";
import { titleTable } from "./titles.ts";
import { newsText } from "../news/deepcut.ts";
import type { LexName } from "./extract.ts";
import { badgeTexts, readBadgeTable } from "../analyze/game_badges.ts";

const REPO = "https://raw.githubusercontent.com/Leanny/splat3/main/data";
const API = "https://api.github.com/repos/Leanny/splat3/contents/data/mush";
/** Game data folder used when the folder list cannot be read (Ver. 12.0.0). */
export const FALLBACK_VERSION = "1200";
const REFRESH_DAYS = 7, SETTLING_DAYS = 3;

type Text = Record<string, Record<string, string>>;
type Row = { Id: number; __RowId: string };
export type Tables = { main: Row[]; sub: Row[]; special: Row[] };

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const usable = (name: unknown): name is string => typeof name === "string" && !!name.trim() && name.trim() !== "-";

export async function datamineNames(text: Text, tables: Tables): Promise<LexName[]> {
  const out: LexName[] = [];
  const byId = (rows: Row[], section: string, prefix: string, kind: LexName["kind"]) => {
    const names = text[section] ?? {};
    for (const r of rows) {
      const name = names[r.__RowId];
      if (Number.isInteger(r.Id) && usable(name)) out.push({ kind, key: btoa(`${prefix}-${r.Id}`), name });
    }
  };
  byId(tables.main, "CommonMsg/Weapon/WeaponName_Main", "Weapon", "weapon");
  byId(tables.sub, "CommonMsg/Weapon/WeaponName_Sub", "SubWeapon", "sub");
  byId(tables.special, "CommonMsg/Weapon/WeaponName_Special", "SpecialWeapon", "special");
  const hashed = async (section: string, prefix: string, kind: LexName["kind"]) => {
    for (const [k, name] of Object.entries(text[section] ?? {})) {
      if (usable(name)) out.push({ kind, key: await sha256(prefix + k), name });
    }
  };
  await hashed("CommonMsg/Gear/GearPowerName", "", "power");
  await hashed("CommonMsg/Gear/GearBrandName", "", "brand");
  await hashed("CommonMsg/Gear/GearName_Head", "Hed_", "gear");
  await hashed("CommonMsg/Gear/GearName_Clothes", "Clt_", "gear");
  await hashed("CommonMsg/Gear/GearName_Shoes", "Shs_", "gear");
  return out;
}

/** The American names of every weapon, sub and special (1.9.4): the words of Nintendo's update page. */
export async function englishNames(fetchJson: (url: string) => Promise<unknown>): Promise<LexName[]> {
  const v = await latestVersion(fetchJson), rows = (x: unknown) => (Array.isArray(x) ? x as Row[] : []);
  const [text, main, sub, special] = await Promise.all([`${REPO}/language/USen.json`, ...["Main", "Sub", "Special"].map((k) => `${REPO}/mush/${v}/WeaponInfo${k}.json`)].map(fetchJson));
  const names = Object.fromEntries(Object.entries((text ?? {}) as Text).filter(([k]) => k.startsWith("CommonMsg/Weapon/WeaponName_")));
  return await datamineNames(names, { main: rows(main), sub: rows(sub), special: rows(special) });
}

/** The newest game-data folder ("1200" for Ver. 12.0.0). */
async function latestVersion(fetchJson: (url: string) => Promise<unknown>): Promise<string> {
  try {
    const list = await fetchJson(API);
    const dirs = Array.isArray(list)
      ? list.filter((e) => e?.type === "dir" && /^\d{3,5}$/.test(e?.name)).map((e) => String(e.name))
      : [];
    return dirs.sort((a, b) => Number(b) - Number(a))[0] ?? FALLBACK_VERSION;
  } catch {
    return FALLBACK_VERSION;
  }
}

/**
 * Whether what was read at `last` is still fresh: a week, but nothing from before a game update, and a day in the three
 * days after one, while the published tables are being completed.
 */
function isFresh(repo: Repo, last: number, now: Date): boolean {
  const update = Date.parse(repo.getMeta("gameVersionAt") ?? ""), days = now.getTime() - update < SETTLING_DAYS * 86400000 ? 1 : REFRESH_DAYS;
  return Number.isFinite(last) && !(last < update) && now.getTime() - last < days * 86400000;
}

/** Fills the names of one language at most once a week. Names learned from SplatNet are kept. */
export async function refreshDatamine(
  repo: Repo,
  lang: AppLang,
  fetchJson: (url: string) => Promise<unknown>,
  now = new Date(),
): Promise<boolean> {
  const metaKey = `datamine:${lang}`;
  const last = Date.parse(repo.getMeta(metaKey) ?? "");
  // Once a week, unless the weapon table (1.3.8) or the badges (1.9.1) are still missing: an older install gets them at once.
  // The kits (1.9.6) came to that table later.
  if (isFresh(repo, last, now) && [...repo.weaponInfo().values()].some((w) => w.special !== undefined) && repo.getMeta(`badgeText:${lang}`) !== null) return false;
  const v = await latestVersion(fetchJson);
  const [text, main, sub, special, badges] = await Promise.all([
    fetchJson(`${REPO}/language/${DATAMINE_FILES[lang]}.json`),
    fetchJson(`${REPO}/mush/${v}/WeaponInfoMain.json`),
    fetchJson(`${REPO}/mush/${v}/WeaponInfoSub.json`),
    fetchJson(`${REPO}/mush/${v}/WeaponInfoSpecial.json`),
    fetchJson(`${REPO}/mush/${v}/BadgeInfo.json`).catch(() => null), // the names do not wait for it
  ]);
  const rows = (x: unknown) => (Array.isArray(x) ? x as Row[] : []);
  const names = await datamineNames((text ?? {}) as Text, { main: rows(main), sub: rows(sub), special: rows(special) });
  repo.insertMissingNames(lang, names);
  storeTitles(repo, lang, text as Text, now);
  storeAwards(repo, lang, (text ?? {}) as Text, now);
  storeWeaponInfo(repo, rows(main), rows(sub), rows(special), now);
  storeBadges(repo, lang, (text ?? {}) as Text, badges, rows(special), now);
  const news = newsText((text ?? {}) as Text);
  if (Object.keys(news).length) repo.setMeta(`news:${lang}`, JSON.stringify({ at: now.toISOString(), news }));
  repo.setMeta(metaKey, now.toISOString());
  return true;
}

/**
 * The game's weapon table for multiplayer (1.3.8): each weapon's Range and family (the start of its row id:
 * Shooter, Charger…), for the composition analysis. Language-free; replaced with each refresh, so it follows patches.
 */
function storeWeaponInfo(repo: Repo, main: Row[], sub: Row[], special: Row[], now: Date) {
  const weapons: Record<number, { range: number; family: string; sub?: number; special?: number }> = {}, ids = (rows: Row[]) => new Map(rows.map((r) => [r.__RowId, r.Id])), subs = ids(sub), specials = ids(special);
  // "Work/Gyml/SpUltraShot.spl__WeaponInfoSpecial.gyml": the name is in the middle.
  const of = (by: Map<string, number>, path: unknown) => by.get(/([^/.]+)\.spl__/.exec(String(path))?.[1] ?? "");
  for (const r of main as { Id?: unknown; __RowId?: unknown; Type?: unknown; Range?: unknown; SubWeapon?: unknown; SpecialWeapon?: unknown }[]) {
    if (r.Type !== "Versus" || typeof r.Id !== "number" || typeof r.Range !== "number" || typeof r.__RowId !== "string") continue;
    weapons[r.Id] = { range: r.Range, family: r.__RowId.split("_")[0], sub: of(subs, r.SubWeapon), special: of(specials, r.SpecialWeapon) };
  }
  if (Object.keys(weapons).length) repo.setMeta("weaponInfo", JSON.stringify({ at: now.toISOString(), weapons }));
}

/** The game's badges (1.9.1): their table, and a sentence for each in the game's own words. */
function storeBadges(repo: Repo, lang: AppLang, text: Text, badges: unknown, special: Row[], now: Date) {
  const table = readBadgeTable(badges);
  if (table.length) repo.setMeta("badgeInfo", JSON.stringify({ at: now.toISOString(), table: table.map((b) => [b.id, b.cat, b.a, b.b, b.name]) }));
  // Kept even when empty: the names are not downloaded again for them before next week.
  if (table.length || repo.getMeta(`badgeText:${lang}`) === null) repo.setMeta(`badgeText:${lang}`, JSON.stringify({ at: now.toISOString(), text: badgeTexts(text, table, special) }));
}

/** The medal names of the language (CommonMsg/VS/VSAwardName), keyed by the game's own award ids. */
function storeAwards(repo: Repo, lang: AppLang, text: Text, now: Date) {
  const names = Object.fromEntries(Object.entries(text?.["CommonMsg/VS/VSAwardName"] ?? {}).filter(([, n]) => usable(n)));
  if (Object.keys(names).length) repo.setMeta(`awards:${lang}`, JSON.stringify({ at: now.toISOString(), names }));
}

function storeTitles(repo: Repo, lang: AppLang, text: Text, now: Date) {
  const table = titleTable(text ?? {});
  if (Object.keys(table.adj).length && Object.keys(table.subj).length) {
    repo.setMeta(`titles:${lang}`, JSON.stringify({ at: now.toISOString(), table }));
  }
}

/** Title tables and medal names of other languages (the ones matches were fetched in), once a week each. */
export async function refreshTitles(
  repo: Repo,
  lang: AppLang,
  fetchJson: (url: string) => Promise<unknown>,
  now = new Date(),
): Promise<boolean> {
  try {
    const at = Date.parse(JSON.parse(repo.getMeta(`titles:${lang}`) ?? "null")?.at ?? "");
    if (isFresh(repo, at, now)) return false;
  } catch { /* refetch */ }
  const text = await fetchJson(`${REPO}/language/${DATAMINE_FILES[lang]}.json`);
  storeTitles(repo, lang, (text ?? {}) as Text, now);
  storeAwards(repo, lang, (text ?? {}) as Text, now);
  return true;
}
