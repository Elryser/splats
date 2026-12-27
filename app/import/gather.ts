// Matches kept by another program (1.9.4): whatever wrote the file, a match is known by its shape. SplatNet's own ones (ikaWidget, s3s,
// s3si.ts, nxapi: the same thing in different wrappings) and stat.ink's. In .json, one per line, .gz or .zip. Nothing is sent anywhere.
import type { VsInfo } from "../collect/source.ts";
import { parseBattleId } from "../collect/match_key.ts";
import { readZip } from "../update/zip.ts";

// deno-lint-ignore no-explicit-any
type Json = any;
export type Gathered = { splatnet: VsInfo[]; statink: Json[]; unread: string[] };
export type FileIn = { name: string; bytes: Uint8Array };

const td = new TextDecoder();
/** One file inside another, no deeper; and never more than this once opened. */
const MAX_OPEN = 1_500_000_000, MAX_FILE = 400_000_000;

const isObj = (o: Json): o is Record<string, Json> => !!o && typeof o === "object" && !Array.isArray(o);
const isDetail = (o: Json) => typeof o.id === "string" && isObj(o.vsRule) && isObj(o.vsMode) && typeof o.playedTime === "string" && Array.isArray(o.myTeam?.players);
const isStatink = (o: Json) => "lobby" in o && "rule" in o && "stage" in o && "start_at" in o && ("weapon" in o || "our_team_players" in o);

/** The matches in any JSON, however deep. */
export function walk(root: Json, out: { splatnet: VsInfo[]; statink: Json[] }) {
  const todo: Json[] = [root];
  while (todo.length) {
    const o = todo.pop();
    if (Array.isArray(o)) {
      for (let i = o.length - 1; i >= 0; i--) if (o[i] && typeof o[i] === "object") todo.push(o[i]);
    } else if (isObj(o)) {
      if (o.type === "VsInfo" && isObj(o.detail) && isDetail(o.detail)) out.splatnet.push({ ...o, groupInfo: o.groupInfo ?? null, listNode: o.listNode ?? null, bankaraMatchChallenge: o.bankaraMatchChallenge ?? null, challengeProgress: o.challengeProgress ?? null } as VsInfo);
      else if (isDetail(o)) out.splatnet.push({ type: "VsInfo", groupInfo: null, listNode: null, bankaraMatchChallenge: null, challengeProgress: null, rankState: null, rankBeforeState: null, detail: o } as unknown as VsInfo);
      else if (isStatink(o)) out.statink.push(o);
      else for (const v of Object.values(o)) if (v && typeof v === "object") todo.push(v);
    }
  }
}

async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

/** A JSON file, or one JSON per line. */
function parse(text: string): Json[] {
  try {
    return [JSON.parse(text)];
  } catch {
    const lines = text.split("\n").filter((l) => l.trim());
    if (lines.length < 2) return [];
    return lines.flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
  }
}

export async function gather(files: FileIn[]): Promise<Gathered> {
  const out: Gathered = { splatnet: [], statink: [], unread: [] };
  let open = 0;
  const read = async (f: FileIn, depth: number): Promise<void> => {
    const n = out.splatnet.length + out.statink.length, miss = () => void (!depth && out.splatnet.length + out.statink.length === n && out.unread.push(f.name));
    open += f.bytes.length;
    if (f.bytes.length > MAX_FILE || open > MAX_OPEN) return miss();
    try {
      if (f.bytes[0] === 0x1f && f.bytes[1] === 0x8b) {
        if (depth < 3) await read({ name: f.name, bytes: await gunzip(f.bytes) }, depth + 1);
      } else if (f.bytes[0] === 0x50 && f.bytes[1] === 0x4b) {
        if (depth < 3) for await (const e of readZip(f.bytes as Uint8Array<ArrayBuffer>, MAX_FILE)) await read({ name: e.path, bytes: e.bytes }, depth + 1);
      } else if (/^\s*[[{]/.test(td.decode(f.bytes.subarray(0, 64)).replace(/^\ufeff/, ""))) {
        for (const j of parse(td.decode(f.bytes).replace(/^\ufeff/, ""))) walk(j, out);
      }
    } catch { /* a damaged file: its matches are not known, and it is named */ }
    miss();
  };
  for (const f of files) await read(f, 0);
  // The same match in two lists, or in two files.
  const seen = new Set<string>();
  const fresh = (k: string | null) => k !== null && !seen.has(k) && !!seen.add(k);
  out.splatnet = out.splatnet.filter((x) => {
    try {
      return fresh(parseBattleId(x.detail.id).key);
    } catch {
      return false;
    }
  });
  out.statink = out.statink.filter((b) => fresh(String(b.uuid ?? b.id ?? JSON.stringify([b.start_at, b.stage, b.rule]))));
  return out;
}
