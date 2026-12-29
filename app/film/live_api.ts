// The addresses of the live reading (1.9.5). A phone follows a replay like the PC, and sets nothing.
import type { App } from "../app.ts";
import { Localizer } from "../lexicon/localize.ts";
import { cleanLive, type LiveState, type Raw } from "./live.ts";
import { settle } from "../ui/js/vision/settle.js";
import type { Film } from "../ui/js/vision/facts.js";
import { outcomeOf, recognised, ruleOf, watchedSeats, type Watched } from "./watched.ts";
import { digest, teamOf } from "./store.ts";
import { metBefore } from "./met.ts";
import { modeSaid } from "./modes.ts";

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

/** What is on screen, with names and pictures. Of a match being played: that it is being played, nothing else. `n`: the film so far the page has already. */
export async function livePayload(app: App, acc: string, remote: boolean, n = -1) {
  const v: LiveState = app.live.live.view(), p = app.live.prefs(), base = { on: p.on, kept: !!app.live.live.last, ...(remote ? {} : { prefs: p, obs: app.live.link.state }) };
  if (v.mode !== "watch") {
    // Between two matches: who plays the one that comes (1.9.8).
    const next = app.live.live.coming(), tags = next?.tags, said = tags && new Localizer(app.repo.lexicon(), app.settings().lang), names = tags && app.live.scenes.who(tags), stage = app.studio.reading.stageId;
    return { ...base, ...v, ...(tags && names && said ? { next: { tags, names, met: metBefore(app.repo, acc, names, said), stage: stage ? said.name("stage", stage, "") || null : null, rule: modeSaid(app.repo, next?.look ?? null) } } : {}) };
  }
  const loc = new Localizer(app.repo.lexicon(), app.settings().lang), row = (key: string) => {
    const m = app.repo.matchRows(acc, [key])[0];
    return m && recognised(app, m, loc);
  };
  const scene = await app.live.scenes.now(), stage = scene?.stageId ?? null;
  return {
    ...base, ...v, match: v.key ? row(v.key) ?? null : null, guesses: v.key ? [] : v.guesses.map((g) => row(g.key)).filter(Boolean), stage: stage ? loc.name("stage", stage, "") || null : null,
    n: scene?.n ?? null, ...(scene && scene.n !== n ? { scene } : {}),
  };
}

/** The replay that has just ended, kept as a match watched. */
export function keepLast(app: App, acc: string): string | null {
  const last = app.live.live.last;
  if (!last) return null;
  const raw: Raw = last.raw, L = last.turf ? 180 : 300, duration = Math.round(Math.max(20, raw.to + L) * 10) / 10, rule = ruleOf(raw.kind, last.turf);
  const film = settle(raw, { rule, duration, players: Array.from({ length: 8 }, (_, ord) => ({ ord, team: ord < 4 ? "us" : "them", deaths: null })) }) as Film | null;
  if (!film) return null;
  film.check = { seen: 0, of: 0, off: 0, covered: film.check.covered };
  const w: Watched = { title: "", rule, outcome: last.won === 0 ? "win" : last.won === 1 ? "loss" : outcomeOf(film), duration, weapons: last.weapons, names: Array(8).fill(""), who: 0, roles: Array(8).fill(null), video: null, set: null, stage: null, tags: Array(8).fill(null), auto: [], gear: Array(8).fill(null) };
  const key = `w-${crypto.randomUUID()}`, seats = watchedSeats(w, film);
  app.repo.saveWatched(acc, key, w, { at: new Date().toISOString(), via: "obs", film, digest: digest(film, w.who, w.outcome, seats, teamOf(app.repo, acc, rule, seats, w.roles)) });
  app.live.live.taken = { raw, key };
  app.live.live.last = null;
  return key;
}

export async function liveRoute(app: App, acc: string, req: Request, url: URL, remote: boolean, body: () => Promise<Record<string, unknown>>): Promise<Response | null> {
  const p = url.pathname;
  if (req.method === "GET" && p === "/api/live") {
    app.live.live.ask();
    return json(await livePayload(app, acc, remote, Number(url.searchParams.get("n") ?? -1)));
  }
  if (remote) return json({ code: "read_only" }, 403);
  if (req.method === "GET" && p === "/api/live/sources") return json({ sources: app.live.link.state === "on" ? await app.live.sources().catch(() => []) : [] });
  if (req.method !== "POST") return null;
  if (p === "/api/live") app.live.save(cleanLive(await body(), app.live.prefs()));
  else if (p === "/api/live/say") app.live.live.say();
  else if (p === "/api/live/choose") app.live.live.choose(String((await body()).key ?? ""));
  else if (p === "/api/live/keep") {
    const key = keepLast(app, acc);
    return key ? json({ key }) : json({ code: "not_found" }, 404);
  } else return null;
  return json(await livePayload(app, acc, remote));
}
