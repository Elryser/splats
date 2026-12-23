import * as posix from "node:path/posix";
import * as win32 from "node:path/win32";

export const APP_NAME = "SPLATS";
export const APP_VERSION = "1.9.2";
export const DEFAULT_PORT = 47321;
export const PORT_RANGE = 10; // 47321..47330
export const SYNC_MIN = 3;
export const SYNC_DEFAULT_MIN = 5;
export const SYNC_MAX = 15;
export const SMALL_SAMPLE = 10;
/** Public repository the Windows builds are published to (the code stays private); the updater reads it. */
export const UPDATE_REPO = "Elryser/splats-releases";
export const USER_AGENT = `SPLATS/${APP_VERSION} (github.com/${UPDATE_REPO})`;
/**
 * SPLATS's own nxapi-auth client id (https://nxapi-auth.fancy.org.uk/oauth/clients). Public, not a secret.
 * null: the one of s3si.ts, the login client SPLATS is built on.
 */
export const NXAPI_CLIENT_ID: string | null = "oBOatY3U3O3t-JQG5x3D7Q";
/**
 * SPLATS's own number at Discord (discord.com/developers/applications, "Application ID"), for the player's status (1.9.1).
 * Public, not a secret. null: no Discord status, its settings are not shown.
 */
export const DISCORD_APP_ID: string | null = "1585338035724095551";

export type Paths = {
  data: string;
  db: string;
  raw: string;
  accounts: string;
  cache: string;
  images: string;
  logs: string;
  run: string;
};

export function defaultDataDir(): string {
  const local = Deno.env.get("LOCALAPPDATA");
  if (local) return win32.join(local, APP_NAME);
  const home = Deno.env.get("HOME") ?? ".";
  return posix.join(home, ".splats");
}

export function resolvePaths(dataDir?: string): Paths {
  const data = dataDir ?? defaultDataDir();
  const p = data.includes("\\") ? win32 : posix;
  return {
    data,
    db: p.join(data, "splats.db"),
    raw: p.join(data, "raw"),
    accounts: p.join(data, "accounts"),
    cache: p.join(data, "cache"),
    images: p.join(data, "cache", "img"),
    logs: p.join(data, "logs"),
    run: p.join(data, "run"),
  };
}
/** The backgrounds and the win and loss pairs of Settings > General (the page's list: ui/js/theme.js). */
export const THEMES = ["black", "oled", "purple", "night", "abyss", "wine"] as const;
export const COLORS = ["lime", "mint", "safe"] as const;
