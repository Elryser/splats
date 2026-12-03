// SplatNet ids are base64 of "VsHistoryDetail-u-<uid>:<LIST>:<yyyymmddThhmmss>_<uuid>".
// The same match has a different id in each list (RECENT, XMATCH…); "<ts>_<uuid>" identifies it.

const VS_RE = /VsHistoryDetail-([a-z0-9-]+):(\w+):(\d{8}T\d{6})_([0-9a-f-]{36})/;

export type BattleIdParts = { uid: string; list: string; time: Date; key: string };

function decode(id: string): string | null {
  try {
    return atob(id);
  } catch {
    return null;
  }
}

export function parseBattleId(id: string): BattleIdParts {
  const plain = decode(id);
  const m = plain ? VS_RE.exec(plain) : null;
  if (!m) throw new Error("Unrecognized battle id");
  const [, uid, list, ts, uuid] = m;
  const time = new Date(
    `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(9, 11)}:${ts.slice(11, 13)}:${ts.slice(13, 15)}Z`,
  );
  return { uid, list, time, key: `${ts}_${uuid}` };
}

export function matchKey(id: string): string {
  return parseBattleId(id).key;
}

/** The player's own account id, the last ":u-…" segment of a VsPlayer id. */
export function playerUidFromId(id: string): string | null {
  const plain = decode(id);
  if (!plain) return null;
  const m = /:u-([a-z0-9]+)$/.exec(plain);
  return m ? m[1] : null;
}
