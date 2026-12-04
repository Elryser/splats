import * as posix from "node:path/posix";
import * as win32 from "node:path/win32";

export const APP_NAME = "SPLATS";
export const APP_VERSION = "0.1.0";
export const DEFAULT_PORT = 47321;
export const PORT_RANGE = 10; // 47321..47330
export const SYNC_MIN = 3;
export const SYNC_DEFAULT_MIN = 5;
export const SYNC_MAX = 15;
export const SMALL_SAMPLE = 10;
export const USER_AGENT = `SPLATS/${APP_VERSION} (github.com/diraisondamien29-ux/splats)`;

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
