// SplatNet 3 GraphQL "persisted query" ids change when Nintendo updates the web app.
// s3si.ts ships the ones it uses; for others (ReplayQuery) we read them from the public web app bundle.
import { join } from "node:path";

export const SPLATNET3_WEB = "https://api.lp1.av5ja.srv.nintendo.net";

export function extractQueryHash(js: string, name: string): string | null {
  const re = new RegExp(`params:\\{id:"([0-9a-f]{64})",metadata:\\{\\},name:"${name}"`);
  return re.exec(js)?.[1] ?? null;
}

export function extractWebViewVersion(js: string): string | null {
  const revision = /"([0-9a-f]{40})"/.exec(js)?.[1];
  const version = /revision_info_not_set.*?=("|`)(\d+\.\d+\.\d+)-/.exec(js)?.[2];
  return revision && version ? `${version}-${revision.slice(0, 8)}` : null;
}

type Cached = { at: number; hashes: Record<string, string>; webViewVersion: string | null };
const WEEK = 7 * 24 * 3600 * 1000;

/** Returns the current id of a SplatNet query, or null when it cannot be found. Cached for 7 days. */
export async function resolveQueryHash(
  name: string,
  fetchText: (url: string) => Promise<string>,
  cacheDir: string,
  now = Date.now(),
): Promise<string | null> {
  const file = join(cacheDir, "query-hashes.json");
  let cached: Cached | null = null;
  try {
    cached = JSON.parse(await Deno.readTextFile(file));
  } catch { /* no cache yet */ }
  if (cached && now - cached.at < WEEK && cached.hashes[name]) return cached.hashes[name];

  const home = await fetchText(`${SPLATNET3_WEB}/`);
  const mainJs = /src="(\/[^"]*?main\.[^"]*?\.js)"/.exec(home)?.[1] ?? /src="(\/.*?\.js)"/.exec(home)?.[1];
  if (!mainJs) return cached?.hashes[name] ?? null;
  const js = await fetchText(SPLATNET3_WEB + mainJs);
  const hash = extractQueryHash(js, name);
  const next: Cached = {
    at: now,
    hashes: { ...(cached?.hashes ?? {}), ...(hash ? { [name]: hash } : {}) },
    webViewVersion: extractWebViewVersion(js),
  };
  await Deno.mkdir(cacheDir, { recursive: true });
  await Deno.writeTextFile(file, JSON.stringify(next));
  return hash;
}
