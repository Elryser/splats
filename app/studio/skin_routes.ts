// The addresses of the player's own pictures (1.9.7), under /api/studio/skins, and of the templates to draw on, under /api/studio/template. OBS on a second PC
// and the phone get the pictures; only this PC changes them.
import type { App } from "../app.ts";
import { makeZip } from "../diag/diagnostics.ts";
import { dict, fill } from "../i18n_server.ts";
import { PARTS, partsOf, template } from "../ui/js/skin.js";
import { stageList } from "../lexicon/stages.ts";
import { Localizer } from "../lexicon/localize.ts";
import { MAX_SKIN } from "./skins.ts";
import { airLang, studioPayload } from "./studio_api.ts";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
type Words = Record<string, unknown>;
const attached = (bytes: Uint8Array | string, type: string, name: string) =>
  new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { "content-type": type, "content-disposition": `attachment; filename="${name.replace(/[^\w. -]/g, "") || "SPLATS"}"; filename*=UTF-8''${encodeURIComponent(name)}` } });

/** What the places of a template say, in the language of the screen: an example of each text, and what the others are. */
export function skinWords(app: App, acc: string) {
  const lang = airLang(app, app.studio.show(acc)), d = dict(lang) as Record<string, Words>, S = d.studio as Record<string, string>, air = d.studio.air as unknown as Record<string, string>, K = d.studio.skin as unknown as Record<string, string & Record<string, string>>;
  const stage = stageList(app.repo, acc, new Localizer(app.repo.lexicon(), lang))[0]?.name ?? "", rule = (d.rulesShort as Record<string, string>).zones, map = fill(air.map, { n: 4 }), n = (v: number, digits = 0) => v.toLocaleString(lang, { minimumFractionDigits: digits });
  const sample: Record<string, string> = {
    "name-a": S.teamA, "name-b": S.teamB, "score-a": "2", "score-b": "1", map, mode: (d.rules as Record<string, string>).zones, stage, where: [rule, stage].filter(Boolean).join(" · "), event: S.event, round: S.round, bo: "BO5",
    value: "71 %", text: S.ownText, message: fill(air.leads, { team: S.teamA, x: 2, y: 1 }), detail: [map, rule, "100 – 48", "4:12"].join(" · "), clock: "4:05", name: S.streamTitle, session: "5 – 2", xp: n(2304.5, 1), delta: `+${n(37.2, 1)}`, goal: fill(air.goalLeft, { n: n(95.5, 1) }), last: (d.outcome as Record<string, string>).winLong,
    ...Object.fromEntries([1, 2, 3, 4].flatMap((i) => [[`caster-${i}`, S.casterName], [`role-${i}`, S.casterRole.split(/ ?[(（]/)[0]]])),
  };
  const zones: Record<string, string> = { "logo-a": `${K.logo} A`, "logo-b": `${K.logo} B`, "logo-winner": K.logo, "wins-a": K.wins, "wins-b": K.wins, photo: K.photo, maps: S.maps, "players-a": `${K.players} A`, "players-b": `${K.players} B`, leaders: K.leaders, next: air.next };
  return { sample, zones, free: { hud: K.hud, gauge: K.gauge }, notes: String(K.notes).split("|"), names: K.part as unknown as Record<string, string> };
}

export async function skinRoute(app: App, acc: string, req: Request, p: string, o: { port: number; remote: boolean }, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const st = app.studio, k = st.skins;
  if (req.method === "GET") {
    const file = /^\/skins\/([a-z0-9]{8})\/file\/([\w.-]+)$/.exec(p);
    if (file) return await k.file(file[1], file[2]) ?? new Response(null, { status: 404 });
    if (o.remote) return json({ code: "read_only" }, 403);
    const pack = /^\/skins\/([a-z0-9]{8})\.zip$/.exec(p), one = /^\/template\/(\w+)\.svg$/.exec(p)?.[1];
    if (pack) {
      const got = await k.pack(pack[1]);
      return got && attached(got.bytes, "application/zip", `SPLATS ${got.name}.zip`);
    }
    const w = skinWords(app, acc);
    if (p === "/template/words") return json(w);
    if (one && one in PARTS) return attached(template(one, w), "image/svg+xml; charset=utf-8", `SPLATS ${w.names[one]}.svg`);
    if (p === "/templates.zip") {
      const enc = new TextEncoder();
      return attached(makeZip(Object.fromEntries(partsOf(st.show(acc).kind).map((x) => [`${w.names[x]}.svg`, enc.encode(template(x, w))]))), "application/zip", "SPLATS.zip");
    }
    return null;
  }
  if (req.method !== "POST") return null;
  if (o.remote) return json({ code: "read_only" }, 403);
  const done = async (more: Record<string, unknown> = {}) => {
    st.tell();
    return json({ ...await studioPayload(app, acc, o), ...more });
  }, wear = (id: string | null) => st.write(acc, { ...st.show(acc), look: { ...st.show(acc).look, skin: id } });
  const part = /^\/skins\/([a-z0-9]{8})\/(\w+)$/.exec(p);
  if (part && req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_SKIN) return json({ code: "skin_big" }, 413);
    const form = await req.formData(), files: Record<string, Uint8Array> = {};
    let about: Record<string, unknown> = {};
    for (const [name, v] of form) {
      if (typeof v !== "string") files[name] = new Uint8Array(await v.arrayBuffer());
      else if (name === "about") {
        try {
          about = JSON.parse(v);
        } catch { /* nothing said of it */ }
      }
    }
    const bad = await k.put(part[1], part[2], files, about);
    return bad ? json({ code: bad }, bad === "not_found" ? 404 : bad === "skin_big" ? 413 : 400) : await done();
  }
  if (p === "/skins/open") {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_SKIN) return json({ code: "skin_big" }, 413);
    const got = await k.open(new Uint8Array(await req.arrayBuffer()));
    if (typeof got === "string") return json({ code: got }, 400);
    wear(got.id);
    return await done({ made: got.id });
  }
  const b = await body();
  if (part) {
    if (b.remove === true) await k.drop(part[1], part[2]);
    else await k.ink(part[1], part[2], b.ink);
    return await done();
  }
  if (p !== "/skins") return null;
  const id = typeof b.id === "string" ? b.id : null;
  if (b.make === true) {
    const s = await k.create(String(b.name ?? "") || (dict(app.settings().lang).studio.skin as unknown as Record<string, string>).mine);
    if (!s) return json({ code: "skin_many" }, 409);
    wear(s.id);
    return await done({ made: s.id });
  }
  if (b.remove === true && id) {
    await k.remove(id);
    if (st.show(acc).look.skin === id) wear(null);
  } else if (typeof b.name === "string" && id) await k.rename(id, b.name);
  else wear(id);
  return await done();
}
