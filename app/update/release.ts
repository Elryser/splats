// Reads GitHub's answer for the latest release of the public builds repository.
import { versionOf } from "./version.ts";

export type Release = {
  version: string;
  notes: string;
  publishedAt: string | null;
  page: string;
  zip: {
    name: string;
    size: number;
    url: string;
    /** SHA-256 that GitHub computed for the asset (hex), when it gives one. */
    sha256: string | null;
    /** Otherwise the "<zip>.sha256" file that CI publishes next to it. */
    hashUrl: string | null;
  };
};

type Asset = { name?: unknown; size?: unknown; browser_download_url?: unknown; digest?: unknown };

/**
 * The release, or null when it is not one SPLATS may install: a draft, a pre-release, no zip for its own
 * version, a download outside `repo`'s releases, or no way to check the zip's SHA-256.
 */
export function parseRelease(json: unknown, repo: string): Release | null {
  if (!json || typeof json !== "object") return null;
  const r = json as Record<string, unknown>;
  if (r.draft === true || r.prerelease === true || typeof r.tag_name !== "string") return null;
  const version = versionOf(r.tag_name);
  if (!version) return null;
  const assets = Array.isArray(r.assets) ? (r.assets as Asset[]) : [];
  const prefix = `https://github.com/${repo}/releases/download/`;
  const zipName = `SPLATS-${version}-win64.zip`;
  const find = (name: string) =>
    assets.find((a) => a?.name === name && typeof a.browser_download_url === "string" && a.browser_download_url.startsWith(prefix));
  const zip = find(zipName);
  if (!zip) return null;
  const digest = typeof zip.digest === "string" ? /^sha256:([0-9a-f]{64})$/i.exec(zip.digest)?.[1]?.toLowerCase() ?? null : null;
  const hashAsset = find(`${zipName}.sha256`);
  const hashUrl = digest ? null : (hashAsset?.browser_download_url as string | undefined) ?? null;
  if (!digest && !hashUrl) return null;
  return {
    version,
    notes: typeof r.body === "string" ? r.body.replace(/\r\n/g, "\n").trim() : "",
    publishedAt: typeof r.published_at === "string" ? r.published_at : null,
    page: typeof r.html_url === "string" && r.html_url.startsWith(`https://github.com/${repo}/`)
      ? r.html_url
      : `https://github.com/${repo}/releases`,
    zip: {
      name: zipName,
      size: typeof zip.size === "number" && zip.size > 0 ? zip.size : 0,
      url: zip.browser_download_url as string,
      sha256: digest,
      hashUrl,
    },
  };
}
