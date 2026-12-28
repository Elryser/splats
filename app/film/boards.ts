// The boards drawn on the plans of the maps (1.9.5): a play made of steps, to show the team; and for a match that was filmed, where each of the
// eight was. A place is a point of the plan. A board weighs a few hundred bytes.
import type { App } from "../app.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import type { Rule } from "../types.ts";
import { cleanStrokes } from "./store.ts";
import { Localizer } from "../lexicon/localize.ts";
import { stageList } from "../lexicon/stages.ts";

const RULES: Rule[] = ["turf", "zones", "tower", "rainmaker", "clams"], STEPS = 24, PUTS = 900, MAX = 400;
/** The board of a match is named after it; the others have a name of their own. */
export const BOARD_ID = /^(?:b-[\w-]{6,60}|m-[\w-]{1,80})$/;
export type Spot = [number, number] | null;
export type Step = { sec: number; pos: Spot[]; draw: ReturnType<typeof cleanStrokes>; text: string };
/** `turn`: how the map is turned, in quarters; `ours`: the end where the first four are at home. */
export type Board = { stage: number; rule: Rule; state: string; turn: number; ours: 0 | 1; name: string; weapons: (string | null)[]; steps: Step[]; puts: [number, number, number, number][] };

const word = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\p{Cc}/gu, " ").trim().slice(0, max) : "");
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 10) / 10 : null);
const spot = (v: unknown): Spot => {
  const x = num((v as unknown[] | null)?.[0], -50, 1300), y = num((v as unknown[] | null)?.[1], -50, 1300);
  return x === null || y === null ? null : [x, y];
};
/** A board as a page sends it, in its bounds; null when it is not one. */
export function cleanBoard(raw: unknown): Board | null {
  const r = raw as Record<string, unknown> | null, stage = Number(r?.stage);
  if (!r || !Number.isInteger(stage) || stage < 1 || stage > 99 || !RULES.includes(r.rule as Rule)) return null;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  return {
    stage, rule: r.rule as Rule, state: /^[a-z]{1,8}$/.test(String(r.state ?? "")) ? String(r.state) : "", turn: [1, 2, 3].includes(r.turn as number) ? r.turn as number : 0, ours: r.ours === 1 ? 1 : 0, name: word(r.name, 60),
    weapons: Array.from({ length: 8 }, (_, k) => {
      const w = list(r.weapons, 8)[k];
      return typeof w === "string" && weaponNumber(w) !== null ? w : null;
    }),
    steps: list(r.steps, STEPS).map((s) => ({ sec: num(s?.sec, 0, 600) ?? 3, pos: Array.from({ length: 8 }, (_, k) => spot(s?.pos?.[k])), draw: cleanStrokes(s?.draw), text: word(s?.text, 240) })),
    puts: list(r.puts, PUTS).flatMap((p) => {
      const t = num(p?.[0], 0, 900), k = p?.[1], at = spot([p?.[2], p?.[3]]);
      return t === null || !at || !Number.isInteger(k) || k < 0 || k > 7 ? [] : [[t, k, ...at] as [number, number, number, number]];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  };
}

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export async function boardRoute(app: App, acc: string, req: Request, url: URL, remote: boolean, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const m = /^\/api\/boards(?:\/([\w-]{1,90}))?$/.exec(url.pathname), get = req.method === "GET";
  if (!m) return null;
  if (!get && remote) return json({ code: "read_only" }, 403);
  if (get && !m[1]) {
    // The plays, the latest first; the boards of the matches are found from their match.
    const loc = new Localizer(app.repo.lexicon(), app.settings().lang);
    return json({ stages: stageList(app.repo, acc, loc).map((s) => ({ id: s.id, name: s.name, img: loc.img("stage", s.id) })), boards: app.repo.boards(acc).flatMap(({ id, at, board }) => {
      const b = id.startsWith("b-") ? cleanBoard(board) : null;
      return b ? [{ id, at, name: b.name, stage: b.stage, rule: b.rule, steps: b.steps.length }] : [];
    }) });
  }
  const id = m[1] === "new" ? `b-${crypto.randomUUID().slice(0, 18)}` : m[1] ?? "";
  if (!BOARD_ID.test(id)) return json({ code: "bad_request" }, 400);
  if (get) {
    const b = app.repo.board(acc, id);
    // A match without a board yet is no fault.
    return b ? json({ id, ...cleanBoard(b)! }) : id.startsWith("m-") ? json(null) : json({ code: "not_found" }, 404);
  }
  if (req.method === "DELETE") return json({ ok: app.repo.dropBoard(acc, id) });
  if (req.method !== "POST") return null;
  const b = cleanBoard(await body());
  if (!b || (m[1] === "new" && app.repo.boards(acc).length >= MAX)) return json({ code: "bad_request" }, 400);
  app.repo.saveBoard(acc, id, new Date().toISOString(), b);
  return json({ id, ...b });
}
