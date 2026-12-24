// SplatNet 3 GraphQL "persisted query" ids change when Nintendo updates the web app.
// s3si.ts ships the ones it uses; for others (ReplayQuery) we read them from the public web app bundle.
import { join } from "node:path";

export const SPLATNET3_WEB = "https://api.lp1.av5ja.srv.nintendo.net";

export function extractQueryHash(js: string, name: string): string | null {
  const re = new RegExp(`params:\\{id:"([0-9a-f]{64})",metadata:\\{\\},name:"${name}"`);
  return re.exec(js)?.[1] ?? null;
}

/** Every persisted query id in the web app bundle, by query name. */
export function extractAllQueryHashes(js: string): Record<string, string> {
  const out: Record<string, string> = {};
  // The metadata are empty, or tell how the query comes by pages.
  for (const m of js.matchAll(/params:\{id:"([0-9a-f]{64})",metadata:\{(?:(?!params:\{)[^]){0,600}?\},name:"([A-Za-z0-9_]+)"/g)) out[m[2]] = m[1];
  return out;
}

/**
 * Ids known to have worked, newest first, tried when the web app bundle cannot be read or does not name the query.
 * Sources: s3si.ts / imink / nxapi lists, and a player's own web app 10.0.0-d15503c4 bundle (WeaponQuery).
 */
export const FALLBACK_QUERY_IDS: Record<string, string[]> = {
  // Web app 10.0 (June 2025) replaced WeaponRecordQuery, which Nintendo now answers with HTTP 400.
  WeaponQuery: ["a329d22727dbec795dcfa1fa93804756a62542dc0a96dfb94c0f710068a2eb38"],
  StageRecordQuery: ["c8b31c491355b4d889306a22bd9003ac68f8ce31b2d5345017cdd30a2c8056f3"],
  FriendListQuery: ["ea1297e9bb8e52404f52d89ac821e1d73b726ceef2fd9cc8d6b38ab253428fb3"],
  DetailTabViewWeaponTopsArRefetchQuery: ["0d97601d58e0eba18ea83fcce9789e35e10413344ccda7f9bb83129a2d7949f4"],
  DetailTabViewWeaponTopsClRefetchQuery: ["42baca97f8038f51ffedc9bf837e820797d31c80cf4bac9b5b400fddb37ff3e1"],
  DetailTabViewWeaponTopsGlRefetchQuery: ["a5237b76a33b7ee3eb79a2fe83f297e0e1324a3bf42bea9182ea49a5396bb053"],
  DetailTabViewWeaponTopsLfRefetchQuery: ["2d23e55747f5365466b9563a89acb21851894b384fdbd33c80f8ee192b3d825b"],
  WeaponRankingDetailQuery: ["a9c97b7c1a9f73e30f51935a2562b48b1f47cc0bf008996473b632b9d2c62cc9"],
  WeaponHistory_PaginationQuery: ["aca45d943fb673c910073249a252c29794356f3fec5657abc6d83006e647b00f"],
  XRankingQuery: [
    "b5b2b330269dc29181fc55e297cd759a36fc02270c879fab6362c3084fff78b2",
    "a5331ed228dbf2e904168efe166964e2be2b00460c578eee49fc0bc58b4b899c",
  ],
  XRankingDetailQuery: ["90932ee3357eadab30eb11e9d6b4fe52d6b35fde91b5c6fd92ba4d6159ea1cb7"],
  DetailTabViewXRankingArRefetchQuery: ["0dc7b908c6d7ad925157a7fa60915523dab4613e6902f8b3359ae96be1ba175f"],
  DetailTabViewXRankingClRefetchQuery: ["485e5decc718feeccf6dffddfe572455198fdd373c639d68744ee81507df1a48"],
  DetailTabViewXRankingGlRefetchQuery: ["6ab0299d827378d2cae1e608d349168cd4db21dd11164c542d405ed689c9f622"],
  DetailTabViewXRankingLfRefetchQuery: ["ca55206629f2c9fab38d74e49dda3c5452a83dd02a5a7612a2520a1fc77ae228"],
};

/** Ids to try for a query: the one read from the web app first, then the known fallbacks, without repeats. */
export function candidateIds(name: string, resolved: string | null): string[] {
  return [...new Set([resolved, ...(FALLBACK_QUERY_IDS[name] ?? [])].filter((x): x is string => !!x))];
}

/**
 * (id, web app version) pairs to try, null meaning the built-in version: the id read from the web app goes
 * with that app's version first; the known ids with the built-in version first. Each pair once.
 */
export function queryAttempts(ids: string[], resolved: string | null, webVer: string | null): [string, string | null][] {
  const out: [string, string | null][] = [];
  for (const id of ids) {
    const vers = id === resolved ? [webVer, null] : [null, webVer];
    for (const v of vers) {
      if (v === undefined || out.some(([i, w]) => i === id && w === v)) continue;
      out.push([id, v]);
    }
  }
  return out;
}

/** The web app version read with the query ids, or null when the web app has not been read yet. */
export async function cachedWebViewVersion(cacheDir: string): Promise<string | null> {
  try {
    const c = JSON.parse(await Deno.readTextFile(join(cacheDir, "query-hashes.json")));
    return typeof c?.webViewVersion === "string" && c.webViewVersion ? c.webViewVersion : null;
  } catch {
    return null;
  }
}

export function extractWebViewVersion(js: string): string | null {
  const revision = /"([0-9a-f]{40})"/.exec(js)?.[1];
  const version = /revision_info_not_set.*?=("|`)(\d+\.\d+\.\d+)-/.exec(js)?.[2];
  return revision && version ? `${version}-${revision.slice(0, 8)}` : null;
}

type Cached = { at: number; hashes: Record<string, string>; webViewVersion: string | null };
const WEEK = 7 * 24 * 3600 * 1000;

async function readCache(cacheDir: string): Promise<Cached | null> {
  try {
    return JSON.parse(await Deno.readTextFile(join(cacheDir, "query-hashes.json")));
  } catch {
    return null; // no cache yet
  }
}

/** Reads the web app: every query id and its version, kept in the cache. Null when its script is not where it was. */
export async function readWebApp(fetchText: (url: string) => Promise<string>, cacheDir: string, now = Date.now()): Promise<Cached | null> {
  const home = await fetchText(`${SPLATNET3_WEB}/`);
  const mainJs = /src="(\/[^"]*?main\.[^"]*?\.js)"/.exec(home)?.[1] ?? /src="(\/.*?\.js)"/.exec(home)?.[1];
  if (!mainJs) return null;
  const js = await fetchText(SPLATNET3_WEB + mainJs), all = extractAllQueryHashes(js), cached = await readCache(cacheDir);
  const next: Cached = { at: now, hashes: { ...(cached?.hashes ?? {}), ...all }, webViewVersion: extractWebViewVersion(js) };
  await Deno.mkdir(cacheDir, { recursive: true });
  await Deno.writeTextFile(join(cacheDir, "query-hashes.json"), JSON.stringify(next));
  return { ...next, hashes: all };
}

/** Returns the current id of a SplatNet query, or null when it cannot be found. Cached for 7 days. */
export async function resolveQueryHash(
  name: string,
  fetchText: (url: string) => Promise<string>,
  cacheDir: string,
  now = Date.now(),
): Promise<string | null> {
  const cached = await readCache(cacheDir);
  if (cached && now - cached.at < WEEK && cached.hashes[name]) return cached.hashes[name];
  return (await readWebApp(fetchText, cacheDir, now))?.hashes[name] ?? cached?.hashes[name] ?? null;
}
