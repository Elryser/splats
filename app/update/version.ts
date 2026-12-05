// Version numbers of SPLATS releases: "0.9.1", "v0.9.1", "0.9.1-rc1".

export type Version = { parts: number[]; pre: string | null };

export function parseVersion(s: string): Version | null {
  const m = /^v?(\d+(?:\.\d+){0,3})(?:-([0-9A-Za-z.-]+))?$/.exec(s.trim());
  if (!m) return null;
  return { parts: m[1].split(".").map(Number), pre: m[2] ?? null };
}

/** < 0 when a is older than b, 0 when equal, > 0 when newer. Unparsable versions count as the oldest. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < Math.max(x.parts.length, y.parts.length); i++) {
    const d = (x.parts[i] ?? 0) - (y.parts[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1; // 0.9.0 is newer than 0.9.0-rc1
  if (y.pre === null) return -1;
  return x.pre.localeCompare(y.pre, "en", { numeric: true });
}

/** The version a tag or folder name stands for, without its "v". */
export function versionOf(tag: string): string | null {
  return parseVersion(tag) ? tag.trim().replace(/^v/, "") : null;
}
