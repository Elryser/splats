// The addresses of the book of maps (1.9.5): the weapons on each map, the one chosen, and the notes. The phone writes them as well:
// it is often in the hand when the map comes up.
import type { App } from "../app.ts";
import type { Filters } from "../types.ts";
import { Localizer } from "../lexicon/localize.ts";
import { stageList } from "../lexicon/stages.ts";
import { BOOK_RULES, choosePick, clearPlan, fillPlan, readBook, weaponMap, writeNote } from "../analyze/map_book.ts";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function mapRoute(app: App, acc: string, req: Request, url: URL, filters: () => Filters, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname, loc = new Localizer(app.repo.lexicon(), app.settings().lang);
  if (req.method === "GET" && p === "/api/map-book") return json(readBook(app.repo, acc));
  if (req.method === "GET" && p === "/api/weapon-map") {
    const rule = BOOK_RULES.find((r) => r === url.searchParams.get("rule"));
    if (!rule) return json({ code: "bad_request" }, 400);
    const { rules: _, ...f } = filters(), stages = stageList(app.repo, acc, loc), names = new Map(stages.map((s) => [s.id, s.name])), m = weaponMap(app.repo.allMatches({ ...f, rules: [rule] }), rule, stages.map((s) => s.id)), book = readBook(app.repo, acc);
    const weapon = (id: string, name = "") => ({ weaponId: id, weaponName: loc.name("weapon", id, name), weaponImg: loc.img("weapon", id) });
    return json({
      rule, weapons: m.weapons.map((w) => ({ ...weapon(w.weaponId, w.weaponName), wr: w.wr })),
      rows: m.rows.map((r) => {
        const pick = book.plan[`${rule}|${r.stageId}`];
        return { ...r, stageName: names.get(r.stageId) ?? r.stageId, stageImg: loc.img("stage", r.stageId), pick: pick ? weapon(pick) : null };
      }).sort((a, b) => b.n - a.n || a.stageName.localeCompare(b.stageName, loc.lang)),
    });
  }
  if (req.method !== "POST") return null;
  const b = await body();
  if (p === "/api/map-book/pick") return choosePick(app.repo, acc, b.rule, b.stageId, b.weaponId ?? null) ? json(readBook(app.repo, acc)) : json({ code: "bad_request" }, 400);
  if (p === "/api/map-book/note") return writeNote(app.repo, acc, b.rule ?? null, b.stageId, b.text) ? json(readBook(app.repo, acc)) : json({ code: "bad_request" }, 400);
  if (p === "/api/map-book/fill") return json({ filled: fillPlan(app.repo, acc, b.rule, app.repo.allMatches({ accountId: acc }), stageList(app.repo, acc, loc).map((s) => s.id)) });
  if (p === "/api/map-book/clear") {
    clearPlan(app.repo, acc, b.rule);
    return json(readBook(app.repo, acc));
  }
  return null;
}
