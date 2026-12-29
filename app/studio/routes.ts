// The studio's addresses (1.6), all under /api/studio. The phone reads them all, and changes the show only (scene,
// score, card, moment, slow motion) when the player allowed it: see phoneMayDrive.
import type { App } from "../app.ts";
import { APP_VERSION } from "../config.ts";
import { makeZip } from "../diag/diagnostics.ts";
import { obsSources } from "./obs_actions.ts";
import { ObsError } from "./obs_ws.ts";
import { cleanCard, emptyShow, giveGame, openGame, patchShow, SCENES, type Side, swap, undoGame } from "./show.ts";
import { unpackResults } from "./result.ts";
import { airPayload, knownNames, studioPayload } from "./studio_api.ts";
import { skinRoute } from "./skin_routes.ts";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export const phoneMayDrive = (method: string, path: string) => method === "POST" && /^\/api\/studio\/(scene|game|card|mark|replay|swap|result|read)$/.test(path);

export async function studioRoute(app: App, acc: string, req: Request, url: URL, o: { port: number; remote: boolean }, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname.slice("/api/studio".length), st = app.studio, now = new Date();
  if (/^\/(skins|template)/.test(p)) return await skinRoute(app, acc, req, p, o, body);
  if (req.method === "GET") {
    if (p === "" || p === "/air") app.schedules.refresh().catch(() => {}); // the maps of the moment; it asks no more than it must
    if (p === "") return json(await studioPayload(app, acc, o, now));
    if (p === "/live") return st.stream();
    if (p === "/air") {
      st.seen(req.headers.get("user-agent"), url.searchParams.get("v"));
      return json({ ...airPayload(app, acc, now, { example: url.searchParams.has("example") }), version: APP_VERSION });
    }
    if (p === "/read") return json(st.reading.state());
    if (p === "/obs") return json({ state: st.link.state, health: st.health, replaying: st.replaying });
    if (p === "/sources") return json({ sources: st.link.state === "on" ? await obsSources(st.link).catch(() => []) : [] });
    if (p === "/pictures.zip" && !o.remote) {
      const files = Object.fromEntries(st.shots.list.map((x, i) => [`${String(i + 1).padStart(4, "0")}.jpg`, x]));
      return new Response(makeZip(files) as Uint8Array<ArrayBuffer>, { headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="SPLATS-images.zip"' } });
    }
    return null;
  }
  if (req.method !== "POST") return null;
  if (o.remote && !(phoneMayDrive(req.method, url.pathname) && st.prefs().remote)) return json({ code: "read_only" }, 403);
  const b = await body(), done = async () => json(await studioPayload(app, acc, o, new Date()));
  /** OBS's answer when it says no, told to the page as it is. */
  const ask = async (f: () => Promise<unknown>) => {
    try {
      await f();
      return await done();
    } catch (e) {
      if (e instanceof ObsError) return json({ code: e.code ? "obs_refused" : "obs_off", message: e.message }, 409);
      if (e instanceof Error && /^(no_browser|replay_\w+)$/.test(e.message)) return json({ code: e.message }, 409);
      throw e;
    }
  };
  if (p === "") {
    st.write(acc, patchShow(st.show(acc), b));
    return await done();
  }
  if (p === "/new") {
    // Another set: the look, your side and the casters stay; the score, the maps and the opponent start again.
    const s = st.show(acc), e = emptyShow();
    st.reading.fresh();
    st.write(acc, { ...s, games: Array.from({ length: s.bo }, () => ({ ...e.games[0] })), b: s.own === "b" ? s.b : { ...s.b, name: "", logo: null, players: [] }, a: s.own === "b" ? { ...s.a, name: "", logo: null, players: [] } : s.a, opponentId: null, card: null, scene: s.onAir ? "start" : e.scene });
    return await done();
  }
  if (p === "/scene") {
    const scene = SCENES.find((x) => x === b.scene);
    if (!scene) return json({ code: "bad_scene" }, 400);
    await st.scene(acc, scene, now, { min: Number(b.min) || 0 });
    return await done();
  }
  if (p === "/off") {
    st.off(acc);
    return await done();
  }
  if (p === "/game") {
    if (b.side !== "a" && b.side !== "b") return json({ code: "bad_side" }, 400);
    const s = st.show(acc), last = s.games.findLast((g) => g.winner);
    // SPLATS has just counted it on the picture: the same point given by hand would count twice.
    if (b.undo !== true && openGame(s) === null && last?.read && last.winner === b.side && now.getTime() - Date.parse(last.at ?? "") < 30_000) return json({ code: "counted" }, 409);
    st.write(acc, b.undo === true ? undoGame(s, b.side as Side) : giveGame(s, b.side as Side, now));
    st.reading.answered();
    return await done();
  }
  if (p === "/read") {
    // The match on screen (1.9.6): turned on here, or what the caster answers about it.
    if (typeof b.on === "boolean" && !o.remote) app.live.save({ ...app.live.prefs(), on: b.on });
    else if (b.side === "a" || b.side === "b") await st.reading.answer(b.side);
    else if (b.skip === true) st.reading.skip();
    else if (b.turn === true) st.reading.turn();
    else return json({ code: "bad_request" }, 400);
    return await done();
  }
  if (p === "/result") {
    // 1.8: pasted by a caster who only watches; or the answer to "whose team is this?".
    const side = b.side === "a" || b.side === "b" ? b.side : undefined, list = b.cancel === true ? [] : side ? st.pending : await unpackResults(String(b.text ?? ""));
    if (b.cancel === true) {
      st.pending = [];
      st.tell();
      return await done();
    }
    if (!list.length) return json({ code: "no_result" }, 400);
    const got = await st.onResults(acc, list, (s) => knownNames(app, acc, s), { side });
    return got === "known" || got === "full" ? json({ code: got === "known" ? "known_result" : "no_place" }, 409) : await done();
  }
  if (p === "/swap") {
    st.write(acc, swap(st.show(acc), b.what === "colors" ? "colors" : "sides"));
    return await done();
  }
  if (p === "/card") {
    const s = st.show(acc), until = b.pin === true ? null : new Date(now.getTime() + s.look.cardSec * 1000).toISOString(), card = b.clear === true ? null : cleanCard(b, until);
    st.write(acc, { ...s, card });
    if (card?.until) Deno.unrefTimer(setTimeout(() => st.tell(), s.look.cardSec * 1000 + 60)); // the screen takes it off
    return await done();
  }
  if (p === "/mark") {
    await st.mark(acc, String(b.text ?? ""), now);
    return await done();
  }
  if (p === "/replay") {
    if (st.link.state !== "on") return json({ code: "obs_off" }, 409);
    // Answers when the slow motion starts, or says why it cannot; the return to the scene goes on by itself.
    return await ask(() => new Promise<void>((ok, no) => {
      const began = setInterval(() => st.replaying && ok(), 40);
      st.replay().then(ok, no).finally(() => clearInterval(began));
    }));
  }
  if (p === "/obs") {
    st.saveObs(b);
    return await done();
  }
  if (p === "/obs/add") {
    const home = /^(localhost|127\.)/.test(st.prefs().host), { urls } = await studioPayload(app, acc, o, now), to = home ? urls.here : urls.lan;
    return to ? await ask(() => st.addScreen(to)) : json({ code: "lan_off" }, 409);
  }
  if (p === "/obs/output" && (b.what === "stream" || b.what === "record")) return await ask(() => st.output(b.what as "stream" | "record", b.on === true));
  if (p === "/pictures") {
    st.shoot(typeof b.source === "string" && b.source ? b.source : null);
    return await done();
  }
  return null;
}
