import { lanAddresses, PHONE_PORT, PhoneServer, readPhone, savePhone } from "./phone.ts";
import { behind } from "../analyze/behind.ts";
import { markOpened, openersPayload, patchCard } from "../coach/openers_api.ts";
import { addReminder } from "../coach/reminders.ts";
import { firstFacts } from "../analyze/first_facts.ts";
import { miniPayload } from "../share/mini.ts";
import { overlayPayload } from "../share/overlay.ts";
import { postTest, publicDiscord, readDiscord, saveDiscord } from "../share/discord_service.ts";
import { matchesCsv } from "../backup/csv.ts";
import { BackupError, backupName, MAX_BACKUP_BYTES, writeLocalBackup } from "../backup/backup.ts";
import { forget, restart } from "../team/era_api.ts";
import { answerNews, nameOpponent, opponentSheet, playerInTeam, readTeam, setTrial, setPayload, teamMatchKeys, teamPayload } from "../team/team_api.ts";
import { analysisPayload, goalsPayload, saveGoals } from "../analyze/analysis_api.ts";
import { type Patch, patchRange } from "../analyze/patches.ts";
import { Localizer } from "../lexicon/localize.ts";
import { buildProfile } from "../analyze/profile.ts";
import { appLangOf } from "../lang.ts";
import { deepCutTalks } from "../news/deepcut.ts";
import { weaponDetail, weaponRows } from "../analyze/weapon_records.ts";
import { stageRecordsPayload } from "../analyze/stage_records.ts";
import type { RankedRule, XRegion } from "../collect/records.ts";
import { type MetaState, mergeCounts, placeIn, sharesFromCounts } from "../analyze/top500.ts";
import { matchStory } from "../analyze/match_story.ts";
import { risingWeapons } from "../analyze/rising.ts";
import { readMissed } from "../collect/sync.ts";
import { buildRecords } from "../analyze/personal_records.ts";
import { buildPeriod, PERIODS, weekStart } from "../analyze/weekly.ts";
import { listSeasons, seasonById } from "../analyze/seasons.ts";
import { buildModeSummary, type ModeGroupId } from "../analyze/mode_summary.ts";
import { buildFatigue } from "../analyze/fatigue.ts";
import { FEELS, goalHistory, goalsKey, journalSummary, sessionDetail, sessionForm, sessionGoals, sessionsOf } from "../coach/coach_api.ts";
import { goalsAt, goalSuggestion, pushGoals, readGoals } from "../analyze/session_goal.ts";
import { formScores } from "../analyze/form.ts";
import { localizeMatch, localizeRow } from "../analyze/localize_payload.ts";
import { playerDetail, searchPlayers, weaponList } from "../analyze/players.ts";
import { bestNineOf, duoOf, friendsWithRecords, setDuel } from "../analyze/research_api.ts";
import { SOUND_MAX_BYTES } from "../coach/sound.ts";
import { achCard, achPayload, readAch, seenAch } from "../coach/achievements.ts";
import { seasonPayload, swapDefi, weekDone, weekPayload } from "../coach/challenges.ts";
import { badgeFamilyPayload, badgesPayload, badgeStarPayload, badgeTable, forecastPayload, ghostPayload, masteryPayload, usualContext } from "../analyze/hub_api.ts";
import { badgeAddress } from "../analyze/game_badges.ts";
import { imageKey, validKey } from "../images/cache.ts";
import type { RotationSlot } from "../schedules/schedules.ts";
import { weaponsForRotation } from "../analyze/rotation_weapons.ts";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type App, LoginError } from "../app.ts";
import { checkRequest } from "./security.ts";
import { APP_VERSION, DEFAULT_PORT, PORT_RANGE } from "../config.ts";
import { buildOverview, currentX } from "../analyze/overview.ts";
import { setStakes, xSetList } from "../analyze/set_stakes.ts";
import { matchupDetail } from "../analyze/matchups.ts";
import { withReplay } from "../analyze/replay_status.ts";
import { rollingWinRate, TREND_GROUPS, TREND_WINDOWS } from "../analyze/trend.ts";
import { anarchySeries } from "../analyze/anarchy_series.ts";
import { goalPlan, RANK_NAMES, rankProgress, rankProjection, rankRange, type RankStart, readGaps } from "../analyze/rank_points.ts";
import { pointsBy, promotions, seasonSummaries } from "../analyze/anarchy_insights.ts";
import { rotationAdvice } from "../analyze/rotation_advice.ts";
import { buildsPayload, trialNow } from "../analyze/builds_api.ts";
import { insightsPayload } from "../analyze/insights_api.ts";
import { cleanCauses, cleanCue, cueKey, deathsKey, deathSummary, readDeaths, saveDeaths, toReview } from "../analyze/deaths.ts";
import { cleanMark, markPeriods, marksKey, MAX_MARKS, readMarks } from "../analyze/marks.ts";
import { cleanTrial, readTrials, startTrial, stopTrial, trialReport, trialsKey } from "../analyze/trials.ts";
import { prepPayload, savePrep } from "../team/prep_api.ts";
import { phoneMayWrite } from "./phone.ts";
import { dict } from "../i18n_server.ts";
import { packResult, resultOf } from "../studio/result.ts";
import { studioRoute } from "../studio/routes.ts";
import { liveRoute } from "../film/live_api.ts";
import { boardRoute } from "../film/boards.ts";
import { proRoute } from "../film/pros.ts";
import { mapRoute } from "./map_api.ts";
import { pageOf, readBook } from "../analyze/map_book.ts";
import { filmRoute } from "../film/routes.ts";
import { botRoute } from "../bot/routes.ts";
import { seasonOf } from "../analyze/seasons.ts";

/** A player's top 500 at the time of a match: their rank that season, and apart, the seasons before (1.9.9). */
function crownsAt(app: App, p: { name: string; nameId: string | null; uid: string | null }, at: string, crowned: boolean) {
  const info = app.crownOf(p.name, p.nameId, at, { ownSeason: !crowned, uid: p.uid });
  return { info: info?.previous ? null : info, past: app.pastCrownOf(p.name, p.nameId, at, p.uid) };
}

/** Your rank and points as you gave them, for one account; null when none or unreadable. */
/** The rank goal you set (1.3.11), kept for the season it was set in. */
function readRankGoal(raw: string | null, now: Date): { rank: string; at: string } | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    const ok = v && typeof v.rank === "string" && RANK_NAMES.includes(v.rank) && typeof v.at === "string";
    return ok && seasonOf(new Date(v.at)).id === seasonOf(now).id ? v : null;
  } catch {
    return null;
  }
}

function readRankStart(raw: string | null): RankStart | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.rank === "string" && Number.isFinite(v.points) && typeof v.at === "string" ? v : null;
  } catch {
    return null;
  }
}
import { buildHeatmap, heatmapOf } from "../analyze/heatmap.ts";
import { buildXpSeries } from "../analyze/xpseries.ts";
import { buildDiagnostics } from "../diag/diagnostics.ts";
import { health } from "../diag/health.ts";
import { causeOf } from "../collect/classify.ts";
import type { Filters, Mode, Rule } from "../types.ts";
import { SourceError } from "../collect/source.ts";

const UI_DIR = resolve(fileURLToPath(new URL("../ui/", import.meta.url)));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const MODES: Mode[] = ["turf", "anarchy_open", "anarchy_series", "x", "challenge", "private", "fest", "other"];
const RULES: Rule[] = ["turf", "zones", "tower", "rainmaker", "clams", "tricolor", "other"];
const GROUPS: Record<string, Mode[]> = {
  x: ["x"],
  anarchy: ["anarchy_open", "anarchy_series"],
  turf: ["turf", "fest"],
  private: ["private"],
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export function parseFilters(url: URL, accountId: string, patches: Patch[] = []): Filters {
  const list = <T extends string>(k: string, allowed: T[]) =>
    (url.searchParams.get(k) ?? "").split(",").filter((x): x is T => (allowed as string[]).includes(x));
  const f: Filters = { accountId };
  const group = url.searchParams.get("group");
  const picked = list("modes", MODES);
  const modes = picked.length ? picked : group && GROUPS[group] ? GROUPS[group] : [];
  if (modes.length) f.modes = modes;
  const rules = list("rules", RULES);
  if (rules.length) f.rules = rules;
  const from = url.searchParams.get("from"), to = url.searchParams.get("to");
  if (from && !isNaN(Date.parse(from))) f.from = new Date(from).toISOString();
  if (to && !isNaN(Date.parse(to))) f.to = new Date(to).toISOString();
  const season = seasonById(url.searchParams.get("season") ?? "");
  if (season) {
    f.from = season.start.toISOString();
    f.to = season.end.toISOString();
  }
  const patch = patchRange(patches, url.searchParams.get("patch") ?? "");
  if (patch) {
    if (!f.from || patch.from > f.from) f.from = patch.from;
    if (patch.to && (!f.to || patch.to < f.to)) f.to = patch.to;
  }
  const w = url.searchParams.get("weaponId");
  if (w) f.weaponId = w;
  if (url.searchParams.get("replay") === "1") f.replayOnly = true;
  const one = (k: string) => url.searchParams.get(k) || undefined;
  if (one("stage")) f.stageId = one("stage");
  if (one("enemy")) f.enemyWeaponId = one("enemy");
  if (one("ally")) f.allyWeaponId = one("ally");
  return f;
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? b : {};
  } catch {
    return {};
  }
}

/**
 * The files of the pages. A page is never kept, and the address of its scripts and styles carries the version
 * (/v/1.7.1/js/app.js): after an update no file of the version before can come out of a browser's cache. The others
 * (texts, pictures) are asked again each time, and answered "same as before" when they are.
 */
async function serveStatic(pathname: string, ifNoneMatch: string | null = null): Promise<Response> {
  let rel: string;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  rel = rel.replace(/^\/v\/[^/]+\/(?=(js|css|fonts|brand|art)\/)/, "/");
  if (rel === "/" || rel === "") rel = "/index.html";
  const file = normalize(join(UI_DIR, rel));
  if (!file.startsWith(UI_DIR) || rel.includes("..")) return new Response("Not found", { status: 404 });
  try {
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    if (type.startsWith("text/html")) {
      const page = (await Deno.readTextFile(file)).replace(/\b(src|href)="(?=(js|css)\/)/g, `$1="v/${APP_VERSION}/`);
      return new Response(page, { headers: { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }
    const st = await Deno.stat(file), etag = `"${APP_VERSION}-${st.size.toString(36)}-${(st.mtime?.getTime() ?? 0).toString(36)}"`;
    if (!st.isFile) return new Response("Not found", { status: 404 });
    const headers = { "content-type": type, "cache-control": "no-cache", etag, "x-content-type-options": "nosniff" };
    return ifNoneMatch === etag ? new Response(null, { status: 304, headers }) : new Response(await Deno.readFile(file), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

function updatePayload(app: App) {
  return { ...app.updater.status(), auto: app.settings().updateCheck, updatedFrom: app.updatedFrom() };
}

/** What the shell needs every 10 s for the "new version" banner and the "updated" notice. */
function updateSummary(app: App) {
  const u = app.updater.status();
  return { state: u.state, error: u.error, version: u.latest?.version ?? null, installable: u.installable, updatedFrom: app.updatedFrom() };
}

/** What the player has played in the last two months, or ever if that is nothing. */
function plays(app: App) {
  const p = app.repo.playsOf(app.accountId!, new Date(Date.now() - 60 * 86_400_000).toISOString());
  return Object.values(p).some(Boolean) ? p : app.repo.playsOf(app.accountId!, "");
}
async function status(app: App) {
  const account = app.accountId ? app.repo.getAccount(app.accountId) : null;
  const iconKey = app.accountId ? app.repo.getProfile(app.accountId)?.iconUrl : null;
  return {
    onAir: !!app.accountId && app.studio.show(app.accountId).onAir,
    version: app.version,
    demo: app.demo,
    consent: app.hasConsent(),
    loggedIn: await app.isLoggedIn(),
    accountId: app.accountId,
    account: account
      ? {
        name: account.name,
        nameId: account.nameId,
        byname: new Localizer(app.repo.lexicon(), app.settings().lang).title(account.byname),
        level: account.level,
        icon: iconKey ? `/img/${iconKey}` : null,
        lastMatchEnd: app.repo.lastMatchEnd(app.accountId!),
      }
      : null,
    sync: app.sync ? app.sync.status() : null,
    plays: app.accountId ? plays(app) : null,
    /** A rule newer than this version, as the game calls it. */
    newRule: app.repo.nameOf("rule", "other", app.settings().lang),
    // 1.9: achievements to be told in the page, without a sound (the first count, a long absence).
    ach: app.accountId ? readAch(app.repo, app.accountId)?.quiet ?? null : null,
    update: updateSummary(app),
    // 1.9.1: whether this SPLATS has a number at Discord, for the player's status.
    discord: app.discordKnown,
    // 1.9.2: what the voice said last, for the phone's subtitles; whether SPLATS can be written to, or talked to.
    said: app.settings().access.captions || app.settings().access.vibrate ? app.voiceRoom.written : null,
    assistant: app.micro.level(),
    // 1.9.3: the chat bubble, once the player's own language model is on.
    bubble: app.micro.bubble(),
    settings: app.settings(),
  };
}

/** One JSON object a line: { step }, { step }..., then { line }. The window going away, or its "stop", stops the question. */
function chatStream(app: App, b: Record<string, unknown>): Response {
  const stop = new AbortController(), enc = new TextEncoder();
  if (!String(b.text ?? "").trim()) return json({ code: "bad_request" }, 400);
  const out = new ReadableStream<Uint8Array>({
    start(ctl) {
      const send = (v: unknown) => {
        if (!stop.signal.aborted) ctl.enqueue(enc.encode(`${JSON.stringify(v)}\n`));
      };
      app.micro.chat("ask", b, { step: (step) => send({ step }), signal: stop.signal }).catch((e) => (app.log.warn("micro: the chat failed", e), { error: "failed" })).then((line) => {
        send({ line: line ?? { error: "not_installed" } });
        if (!stop.signal.aborted) ctl.close();
      });
    },
    cancel: () => stop.abort(),
  });
  return new Response(out, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

const IMG_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/** The real type of a raster image (the Switch user icon is stored as .png but can be a JPEG). */
function sniff(bytes: Uint8Array, byExt: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) return "image/webp";
  return byExt;
}

async function serveImage(app: App, p: string): Promise<Response> {
  let key: string | null = null;
  try {
    key = validKey(decodeURIComponent(p.slice("/img/".length)));
  } catch { /* bad escape */ }
  if (!key) return new Response(null, { status: 404 });
  try {
    const bytes = await Deno.readFile(app.images.file(key)).catch((e) => badgePicture(app, key, e));
    const ext = key.split(".").pop()!.toLowerCase();
    const headers: Record<string, string> = {
      "content-type": ext === "svg" ? IMG_TYPES.svg : sniff(bytes, IMG_TYPES[ext] ?? "application/octet-stream"),
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    };
    // An SVG opened on its own must never run anything in the engine's origin.
    if (ext === "svg") headers["content-security-policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    return new Response(bytes, { headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}

/** A badge of the game's table that has never been looked at (1.9.2): fetched now, from where the table comes from. */
async function badgePicture(app: App, key: string, missing: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const name = /^badge\/(\w+)\.png$/.exec(key)?.[1];
  if (!name || !badgeTable(app.repo).some((b) => b.name === name)) throw missing;
  return new Uint8Array(await app.images.open(key, badgeAddress(name)));
}

function imgUrl(url: string | null | undefined): string | null {
  const k = url ? imageKey(url) : null;
  return k ? `/img/${k}` : null;
}

function schedulesPayload(app: App, now: Date) {
  const rec = app.accountId ? app.repo.stageRuleRecords(app.accountId) : new Map<string, { w: number; l: number }>();
  const rows = app.accountId ? app.repo.allMatches({ accountId: app.accountId }) : [];
  const loc = new Localizer(app.repo.lexicon(), app.settings().lang);
  /** Your weapons for this rotation's rule and maps (idea 2, 1.2); none for Splatfest rotations. */
  const weapons = (sl: RotationSlot) =>
    sl.mode === "fest" ? [] : weaponsForRotation(rows, sl.rule, sl.stages.map((st) => st.id)).map((w) => ({
      ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
    }));
  // Your record per rule, all maps (1.3.11): what a rotation's maps are compared with.
  const ruleRec = new Map<string, { w: number; l: number }>();
  for (const [k, r] of rec) {
    const rule = k.split("|")[1];
    const t = ruleRec.get(rule) ?? { w: 0, l: 0 };
    ruleRec.set(rule, { w: t.w + r.w, l: t.l + r.l });
  }
  // 1.9.5: the weapon chosen for each map, and what the player wrote to read again there.
  const book = app.accountId ? readBook(app.repo, app.accountId) : { plan: {}, notes: {} };
  const own = (stageId: string, rule: string) => {
    const { pick, notes } = pageOf(book, rule, stageId);
    return { pick: pick ? { weaponId: pick, weaponName: loc.name("weapon", pick, ""), weaponImg: loc.img("weapon", pick) } : null, notes };
  };
  const decorate = (sl: RotationSlot) => ({
    ...sl,
    event: sl.event ?? null,
    variant: sl.variant ?? null,
    weapons: weapons(sl),
    advice: sl.mode === "fest" || !app.accountId ? null
      : rotationAdvice(sl.stages.map((st) => rec.get(`${st.id}|${sl.rule}`) ?? { w: 0, l: 0 }), ruleRec.get(sl.rule) ?? { w: 0, l: 0 }),
    stages: sl.stages.map((st) => {
      const r = rec.get(`${st.id}|${sl.rule}`) ?? { w: 0, l: 0 };
      const n = r.w + r.l;
      return { ...st, img: imgUrl(st.img), w: r.w, l: r.l, n, rate: n ? r.w / n : null, ...own(st.id, sl.rule) };
    }),
  });
  const f = app.schedules.fest(now);
  let fest = null;
  if (f) {
    const ms = app.accountId && f.status === "active" ? app.repo.allMatches({ accountId: app.accountId, modes: ["fest"], from: f.start, to: f.end }) : [];
    const tri = app.schedules.all(now).find((sl) => sl.mode === "fest" && sl.variant === "tricolor");
    fest = {
      ...f,
      img: imgUrl(f.img),
      teams: f.teams.map((tm) => ({ ...tm, img: imgUrl(tm.img) })),
      record: { wins: ms.filter((m) => m.outcome === "win").length, losses: ms.filter((m) => m.outcome === "loss").length },
      tricolor: tri ? decorate(tri) : null,
    };
  }
  return {
    current: app.schedules.current(now).map(decorate),
    nextX: app.schedules.upcoming(now, "x", 6).map(decorate),
    slots: app.schedules.all(now).map(decorate),
    fest,
  };
}

export async function handle(req: Request, app: App, port: number, opts: { readOnly?: boolean } = {}): Promise<Response> {
  const denied = checkRequest(req, port);
  if (denied) return denied;
  const url = new URL(req.url);
  const p = url.pathname;
  if (p.startsWith("/img/")) return req.method === "GET" ? await serveImage(app, p) : new Response(null, { status: 405 });
  if (!p.startsWith("/api/")) return req.method === "GET" ? await serveStatic(p, req.headers.get("if-none-match")) : new Response(null, { status: 405 });

  // The phone gateway already refuses changes; this keeps any other read-only caller from making them.
  if (opts.readOnly && req.method !== "GET" && req.method !== "HEAD" && !phoneMayWrite(req.method, p)) return json({ code: "read_only" }, 403);
  try {
    if (req.method === "GET" && p === "/api/status") return json({ ...(await status(app)), readOnly: !!opts.readOnly });
    if (req.method === "GET" && p === "/api/update") return json(updatePayload(app));
    if (req.method === "POST" && p === "/api/update/check") {
      await app.updater.check();
      return json(updatePayload(app));
    }
    if (req.method === "POST" && p === "/api/update/install") {
      app.updater.install().catch(() => {}); // runs in the background; the page polls GET /api/update
      return json(updatePayload(app));
    }
    // 1.9.9: back to the version before. A backup is kept first, whatever that version makes of the data.
    if (req.method === "POST" && p === "/api/update/previous") {
      await app.updater.findPrevious(app.cameFrom());
      return json(updatePayload(app));
    }
    if (req.method === "POST" && p === "/api/update/back") {
      if (!app.updater.status().previous) return json({ code: "not_ready" }, 409);
      await writeLocalBackup(app.repo, app.paths, app.version);
      app.updater.goBack().catch(() => {});
      return json(updatePayload(app));
    }
    if (req.method === "POST" && p === "/api/update/restart") {
      if (!app.updater.canRestart() || !app.exitForUpdate) return json({ code: "not_ready" }, 409);
      const exit = app.exitForUpdate;
      setTimeout(exit, 300); // after this answer has left
      return json({ restarting: true, version: app.updater.status().latest?.version ?? null });
    }
    if (req.method === "POST" && p === "/api/update/seen") {
      app.markUpdateSeen();
      return json(updatePayload(app));
    }
    if (req.method === "GET" && p === "/api/settings") return json(app.settings());
    if (req.method === "POST" && p === "/api/settings") return json(await app.saveSettings(await body(req)));
    // The stop-loss sound (1.3.3): the player's own WAV or MP3, a test on the PC, or back to SPLATS's chime.
    if (req.method === "GET" && p === "/api/sound") return json(await app.soundState());
    if (req.method === "DELETE" && p === "/api/sound") {
      await app.clearSound();
      return json(await app.soundState());
    }
    if (req.method === "POST" && p === "/api/sound/test") {
      await app.testSound(url.searchParams.get("kind") === "unlock" ? "unlock" : "loss");
      return json({ ok: true });
    }
    // The voice (1.9.1): the PC's voices, what it would say, and a try.
    if (req.method === "GET" && p === "/api/voice") return json(await app.voice());
    if (req.method === "POST" && p === "/api/voice/scan") return json(await app.voice(true));
    if (req.method === "POST" && p === "/api/voice/test") {
      await app.testVoice();
      return json({ ok: true });
    }
    // A natural voice speaks from an open window of this PC, never from a phone.
    if (p === "/api/voice/live" && req.method === "GET") return opts.readOnly ? json({ code: "read_only" }, 403) : app.voiceRoom.stream();
    if (req.method === "POST" && (p === "/api/voice/claim" || p === "/api/voice/done")) {
      const b = await body(req), n = Number(b?.n);
      return json({ go: p === "/api/voice/claim" ? app.voiceRoom.claim(n) : app.voiceRoom.done(n, b?.ok === true) });
    }
    if (req.method === "POST" && p === "/api/voice/over") {
      app.voiceRoom.over();
      return json({ ok: true });
    }
    // The Discord status (1.9.1); its settings go with the others.
    if (req.method === "GET" && p === "/api/presence") return opts.readOnly ? json({ code: "read_only" }, 403) : json(await app.presence());
    // Talking to SPLATS (1.9.1): the settings page, then the program that listens. Never from a phone.
    if (p.startsWith("/api/micro") && opts.readOnly) return json({ code: "read_only" }, 403);
    // The Discord bot (1.9.3): this PC only.
    if (p === "/api/bot" || p.startsWith("/api/bot/")) {
      return opts.readOnly ? json({ code: "read_only" }, 403) : await botRoute(app, req, url, () => body(req)) ?? json({ code: "not_found" }, 404);
    }
    if (p === "/api/micro") {
      if (req.method === "GET") return json(app.micro.state(url.searchParams.get("level") === "1"));
      if (req.method === "DELETE") {
        await app.micro.uninstall(url.searchParams.get("only") === "voice" ? "voice" : undefined);
        return json(app.micro.state());
      }
    }
    if (req.method === "POST" && p === "/api/micro/install") {
      const level = (await body(req).catch(() => null))?.level === "text" ? "text" : "voice";
      app.micro.install(level).catch((e) => app.log.warn("micro not installed", e));
      return json(app.micro.state());
    }
    if (req.method === "POST" && p === "/api/micro/pause") {
      app.micro.sleep((await body(req))?.on === true);
      return json(app.micro.state());
    }
    // 1.9.2: a question in writing; what a window did with an order; the microphone of the search; the pack's own scripts.
    if (req.method === "POST" && p === "/api/micro/ask") {
      const text = String((await body(req))?.text ?? "").trim();
      return text ? json(await app.micro.ask(text) ?? { code: "not_installed" }) : json({ code: "bad_request" }, 400);
    }
    // The chat bubble (1.9.3): what was said; a question, whose steps then answer come one line at a time; a new conversation.
    if (p === "/api/micro/chat") {
      if (req.method === "GET") return json(await app.micro.chat("view") ?? { code: "not_installed" });
      if (req.method === "DELETE") return json(await app.micro.chat("clear") ?? { code: "not_installed" });
      if (req.method === "POST") return chatStream(app, await body(req) ?? {});
    }
    if (req.method === "POST" && p === "/api/micro/shown") {
      app.micro.shown(await body(req) ?? {});
      return json({ ok: true });
    }
    if (req.method === "POST" && p === "/api/micro/dictate") {
      const b = await body(req);
      app.micro.dictate(b?.on === true, b?.chat === true);
      return json({ ok: true });
    }
    // The player's own language model: its key comes in, and never goes out again.
    const ai = /^\/api\/micro\/ai(?:\/(models|test))?$/.exec(p);
    if (ai && (ai[1] === "models" ? req.method === "GET" : ai[1] === "test" ? req.method === "POST" : req.method === "GET" || req.method === "POST")) {
      return json(await app.micro.ai((ai[1] as "models" | "test" | undefined) ?? (req.method === "POST" ? "save" : "view"), req.method === "POST" ? await body(req) ?? {} : {}) ?? { code: "not_installed" });
    }
    const script = req.method === "GET" ? /^\/api\/micro\/(pilot|read)\.js$/.exec(p)?.[1] : null;
    if (script) {
      const file = join(app.micro.pack.voiceDir, ...(script === "read" ? ["pages", "read.js"] : ["pilot.js"])), js = await Deno.readTextFile(file).catch(() => null);
      return js === null ? json({ code: "not_installed" }, 404) : new Response(js, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
    }
    // A page of another site can ask for this address, but not with this header: it would take the program's place.
    if (req.method === "GET" && p === "/api/micro/live") return req.headers.get("x-splats") === "1" ? app.micro.link.stream() : json({ code: "forbidden" }, 403);
    const micro = req.method === "POST" ? /^\/api\/micro\/(hello|state|ready|key|level|flip|heard)$/.exec(p)?.[1] : null;
    if (micro) {
      app.micro.link.take(micro, (await body(req)) ?? {});
      return json({ ok: true });
    }
    if (req.method === "POST" && p === "/api/sound") {
      if (Number(req.headers.get("content-length") ?? 0) > SOUND_MAX_BYTES) return json({ code: "sound_too_big" }, 413);
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > SOUND_MAX_BYTES) return json({ code: "sound_too_big" }, 413);
      // deno-lint-ignore no-control-regex -- control characters are what this strips
      const name = (url.searchParams.get("name") ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 120);
      if (!await app.setSound(bytes, name)) return json({ code: "sound_invalid" }, 400);
      return json(await app.soundState());
    }
    if (req.method === "POST" && p === "/api/setup/consent") {
      app.giveConsent();
      return json({ ok: true });
    }
    if (req.method === "POST" && p === "/api/setup/login/start") {
      if (!app.hasConsent()) return json({ code: "consent_required" }, 409);
      const b = await body(req).catch(() => ({}));
      return json(await app.loginStart({ add: (b as { add?: unknown }).add === true }));
    }
    if (req.method === "POST" && p === "/api/setup/login/finish") {
      if (!app.hasConsent()) return json({ code: "consent_required" }, 409);
      const b = await body(req);
      await app.loginFinish(String(b.callbackUrl ?? ""));
      return json({ ok: true });
    }
    if (req.method === "GET" && p === "/api/accounts") return json(await app.accounts());
    if (req.method === "POST" && p === "/api/accounts/active") {
      await app.setActive(String((await body(req)).id ?? ""));
      return json({ ok: true });
    }
    if (req.method === "POST" && p === "/api/accounts/logout") {
      await app.logout(String((await body(req)).id ?? ""));
      return json({ ok: true });
    }
    if (req.method === "GET" && p === "/api/deepcut") {
      const lang = app.settings().lang;
      let news = null;
      try {
        news = JSON.parse(app.repo.getMeta(`news:${lang}`) ?? "null")?.news ?? null;
      } catch { /* no newscast text yet */ }
      const now = new Date();
      const icons = app.deepCutIcons();
      return json({
        icons: Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, v ? `/img/${v}` : null])),
        talks: deepCutTalks(news, now, { challengeOn: app.schedules.current(now).some((s) => s.mode === "challenge") }),
      });
    }
    if (req.method === "GET" && p === "/api/schedules") {
      // Answer from the cached rotations right away; only the very first load waits for the network.
      if (app.schedules.hasData()) app.schedules.refresh().catch(() => {});
      else await app.schedules.refresh();
      const now = new Date();
      return json(schedulesPayload(app, now));
    }

    // 1.9.4: from one PC to another: before any login, on the new one.
    if (p === "/api/move" && req.method === "GET") return json({ state: app.mover.state(), here: app.accountId ? app.repo.countMatches({ accountId: app.accountId }) : 0 });
    if (p === "/api/move/receive" && req.method === "POST") return json({ state: app.mover.receive() });
    if (p === "/api/move/stop" && req.method === "POST") {
      app.mover.stop();
      return json({ state: app.mover.state() });
    }
    if (p === "/api/move/send" && req.method === "POST") return json({ state: await app.mover.send(String((await body(req))?.code ?? "")) });
    const accountId = app.accountId;
    if (!accountId) return json({ code: "not_logged_in" }, 409);
    const loc = new Localizer(app.repo.lexicon(), app.settings().lang);
    if (req.method === "GET" && p === "/api/profile") {
      const v = buildProfile(app.repo, accountId, loc, new Date());
      return v ? json(v) : json({ code: "not_found" }, 404);
    }
    if (req.method === "GET" && p === "/api/weapon-records") {
      return json(weaponRows(app.repo, accountId, loc));
    }
    const weapon = /^\/api\/weapon-records\/([^/]+)$/.exec(p);
    if (req.method === "GET" && weapon) {
      let id = "";
      try {
        id = decodeURIComponent(weapon[1]);
      } catch { /* bad escape: not found */ }
      const d = id ? weaponDetail(app.repo, accountId, loc, id) : null;
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    if (req.method === "GET" && p === "/api/stage-records") {
      return json(stageRecordsPayload(app.repo, accountId, loc));
    }
    if (req.method === "GET" && ["/api/top500", "/api/top500/meta", "/api/top500/weapons", "/api/top500/past"].includes(p)) {
      const rule = url.searchParams.get("rule") as RankedRule | null;
      if (!rule || !["zones", "tower", "rainmaker", "clams"].includes(rule)) return json({ code: "bad_request" }, 400);
      const rq = url.searchParams.get("region");
      const both = rq === "both" && p === "/api/top500/meta";
      if (rq && !both && rq !== "ATLANTIC" && rq !== "PACIFIC") return json({ code: "bad_request" }, 400);
      const region: XRegion = rq === "ATLANTIC" || rq === "PACIFIC" ? rq : app.settings().xRegion;
      const im = (k: string | null | undefined) => (k ? `/img/${k}` : null);
      try {
        if (both) {
          // Both divisions as one top 1000; the comparison only when each has a week-old count.
          const [a, b] = [await app.top500Meta(rule, "ATLANTIC"), await app.top500Meta(rule, "PACIFIC")];
          const cur = mergeCounts(a.current, b.current);
          const prev = a.previous && b.previous ? mergeCounts(a.previous, b.previous) : null;
          return json({
            region: "both",
            season: { id: cur.seasonId, name: cur.seasonName },
            at: cur.at,
            total: cur.total,
            previous: prev ? { at: prev.at, seasonName: prev.seasonName, sameSeason: a.previous!.seasonId === a.current.seasonId } : null,
            weapons: sharesFromCounts(cur, prev).slice(0, 30).map((w) => ({
              ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
            })),
          });
        }
        if (p === "/api/top500/weapons") {
          const r = await app.weaponTops(rule, region);
          return json({
            region, at: r.at, season: { id: r.id, name: r.name },
            entries: r.entries.map((e) => ({
              rank: e.rank, power: e.power, name: e.name, nameId: e.nameId, byname: loc.title(e.byname), weaponId: e.weaponId,
              weaponName: e.weaponId ? loc.name("weapon", e.weaponId, e.weaponName ?? "") : e.weaponName,
              weaponImg: (e.weaponId ? loc.img("weapon", e.weaponId) : null) ?? im(e.weaponImg),
            })),
          });
        }
        if (p === "/api/top500/past") return json({ region, ...(await app.pastCuts(rule, region)) });
        if (p === "/api/top500/meta") {
          const st = await app.top500Meta(rule, region);
          return json({
            region: st.region,
            season: { id: st.current.seasonId, name: st.current.seasonName },
            at: st.current.at,
            total: st.current.total,
            previous: st.previous ? { at: st.previous.at, seasonName: st.previous.seasonName, sameSeason: st.previous.seasonId === st.current.seasonId } : null,
            weapons: sharesFromCounts(st.current, st.previous).slice(0, 30).map((w) => ({
              ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId),
            })),
          });
        }
        const r = await app.top500(rule, region);
        const prof = app.repo.getProfile(accountId);
        const since = r.history[0]?.date ?? new Date().toISOString().slice(0, 10);
        // Your X Power at the end of each day since the first snapshot, from your X matches of this rule.
        const days = new Map<string, number>();
        for (const m of app.repo.allMatches({ accountId, modes: ["x"], rules: [rule] })) {
          const v = m.xpAfter ?? m.xpBefore;
          if (v == null) continue;
          if (m.playedAt.slice(0, 10) >= since) days.set(m.playedAt.slice(0, 10), v);
        }
        // This season's only: a rule not played since the season began has no current X Power.
        const mine = currentX(app.repo, accountId, rule).xp;
        // Where your X Power would stand in this division's list (theoretical in the division you don't play in).
        let place: { rank: number | null; gap: number | null } | null = null;
        if (url.searchParams.get("place") === "1" && mine != null) {
          const st = await app.top500Meta(rule, region);
          place = st.current.powers ? placeIn(st.current.powers, mine) : null;
        }
        const logo = app.divisionLogos()[region];
        return json({ ...r, mine, gap: mine != null && r.power500 != null ? Math.round((r.power500 - mine) * 10) / 10 : null,
          mine_division: app.settings().xRegion === region, place, logo: logo ? `/img/${logo}` : null,
          rankNow: app.settings().xRegion === region ? prof?.extras?.xRankNow?.[rule] ?? null : null,
          mineHistory: [...days].map(([date, power]) => ({ date, power })) });
      } catch (e) {
        return json({ code: e instanceof SourceError ? e.kind : "upstream" }, 502);
      }
    }
    if (req.method === "GET" && p === "/api/xranking") {
      const rule = url.searchParams.get("rule");
      const page = Math.round(Number(url.searchParams.get("page") ?? 1));
      if (!rule || !["zones", "tower", "rainmaker", "clams"].includes(rule) || !(page >= 1 && page <= 5)) {
        return json({ code: "bad_request" }, 400);
      }
      const rq = url.searchParams.get("region");
      const region: XRegion = rq === "ATLANTIC" || rq === "PACIFIC" ? rq : app.settings().xRegion;
      const logos = app.divisionLogos();
      const prof = app.repo.getProfile(accountId);
      const me = {
        rankNow: prof?.extras?.xRankNow?.[rule as RankedRule] ?? null,
        rankMax: prof?.xMax?.[rule as RankedRule]?.rank ?? null,
        rankMaxSeason: prof?.xMax?.[rule as RankedRule]?.season ?? null,
        powerNow: currentX(app.repo, accountId, rule as RankedRule).xp,
      };
      const base = {
        division: region,
        mine: app.settings().xRegion,
        logos: { ATLANTIC: logos.ATLANTIC ? `/img/${logos.ATLANTIC}` : null, PACIFIC: logos.PACIFIC ? `/img/${logos.PACIFIC}` : null },
        me,
      };
      try {
        const r = await app.xRanking(rule as RankedRule, page, region);
        const im = (k: string | null | undefined) => (k ? `/img/${k}` : null);
        return json({
          ...base,
          ranking: {
            ...r,
            entries: r.entries.map((e) => ({
              ...e,
              weaponName: e.weaponId ? loc.name("weapon", e.weaponId, e.weaponName ?? "") : e.weaponName,
              byname: loc.title(e.byname),
              weaponImg: (e.weaponId ? loc.img("weapon", e.weaponId) : null) ?? im(e.weaponImg),
              nameplate: e.nameplate ? { bg: im(e.nameplate.bg), text: e.nameplate.text, badges: e.nameplate.badges.map(im) } : null,
            })),
          },
        });
      } catch (e) {
        app.log.warn("X Ranking unavailable", e);
        return json({ ...base, ranking: null, error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method === "POST" && p === "/api/sync") {
      // The refresh button: a full sync, answered at once (the page follows it through /api/status).
      app.sync?.syncNow();
      return json({ ok: true });
    }
    if (req.method === "POST" && p === "/api/sync/pause") {
      app.sync?.setPaused((await body(req)).paused === true);
      return json(app.sync?.status() ?? null);
    }
    if (req.method === "GET" && p === "/api/overview") {
      const o = buildOverview(app.repo, parseFilters(url, accountId, app.settings().patches));
      return json({ ...o, lastMatches: o.lastMatches.map((m) => localizeRow(m, loc)) });
    }
    if (req.method === "GET" && p === "/api/heatmap") {
      const f = parseFilters(url, accountId, app.settings().patches);
      const tid = url.searchParams.get("team");
      const keys = tid ? teamMatchKeys(app.repo, accountId, Number(tid) || -1) : null;
      if (tid && !keys) return json({ code: "not_found" }, 404);
      const hm = keys ? heatmapOf(app.repo.allMatches(f).filter((m) => keys.has(m.key))) : buildHeatmap(app.repo, f);
      return json({
        ...hm,
        rows: hm.rows.map((r) => ({ ...r, stageName: loc.name("stage", r.stageId, r.stageName), stageImg: loc.img("stage", r.stageId) })),
      });
    }
    if (req.method === "GET" && p === "/api/sessions") {
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 30) || 30));
      const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset") ?? 0) || 0));
      // day=YYYY-MM-DD: the sessions started that day (local time), from the month's calendar (1.3.8).
      const day = url.searchParams.get("day");
      const onDay = (iso: string) => {
        const d = new Date(iso);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` === day;
      };
      const all = sessionsOf(app, accountId).sessions.filter((x) => !day || onDay(x.start));
      const items = all.slice(offset, offset + limit);
      // total=1: one page and the count, for the Sessions page; otherwise the plain list as before.
      return json(url.searchParams.get("total") === "1" ? { items, total: all.length } : items);
    }
    if (req.method === "GET" && p === "/api/session/current") {
      const { sessions, rows } = sessionsOf(app, accountId);
      const s = sessions[0];
      if (!s?.current) return json(null);
      const f = sessionForm(rows, s);
      return json({ ...s, luck: f.luck, formLow: f.formLow, held: f.held, goals: sessionGoals(app.repo, accountId, s, rows) });
    }
    if (req.method === "GET" && p === "/api/goal") {
      const rows = app.repo.allMatches({ accountId });
      return json({ goals: goalsAt(goalHistory(app.repo, accountId), new Date().toISOString()), suggest: goalSuggestion(rows) });
    }
    if (req.method === "POST" && p === "/api/goal") {
      const g = readGoals(await body(req), new Date().toISOString());
      if (!g) return json({ code: "bad_goal" }, 400);
      // 1.3.26: edits made before any new match replace the last entry (see pushGoals).
      const hist = pushGoals(goalHistory(app.repo, accountId), g, app.repo.latestMatchAt(accountId));
      app.repo.setMeta(goalsKey(accountId), JSON.stringify(hist.slice(-200)));
      return json({ ok: true });
    }
    const sess = /^\/api\/sessions\/(\d{8}T\d{6})$/.exec(p);
    if (req.method === "GET" && sess) {
      const d = sessionDetail(app, accountId, sess[1], loc);
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    const rev = /^\/api\/reviews\/([^/]+)$/.exec(p);
    if (req.method === "POST" && rev) {
      const b = await body(req) as { done?: unknown; note?: unknown };
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) || null : null;
      return app.repo.setReview(accountId, decodeURIComponent(rev[1]), b.done === true, note)
        ? json({ ok: true })
        : json({ code: "not_found" }, 404);
    }
    if (req.method === "POST" && p === "/api/journal") {
      const b = await body(req) as { target?: unknown; feel?: unknown; tag?: unknown };
      const target = String(b.target ?? "");
      const ok = target.startsWith("match:")
        ? app.repo.hasMatch(accountId, target.slice(6))
        : /^session:\d{8}T\d{6}$/.test(target);
      if (!ok) return json({ code: "not_found" }, 404);
      const feel = FEELS.includes(b.feel as never) ? String(b.feel) : null;
      const tag = typeof b.tag === "string" ? b.tag.trim().slice(0, 30) || null : null;
      app.repo.setJournal(accountId, target, feel, tag, new Date().toISOString());
      app.checkAchievements(accountId);
      return json({ ok: true });
    }
    if (req.method === "GET" && p === "/api/fatigue") {
      const scores = formScores(app.repo.allMatches({ accountId })); // judged against all your matches
      return json(buildFatigue(app.repo.allMatches(parseFilters(url, accountId, app.settings().patches)), app.settings().sessionGapMin, scores));
    }
    if (req.method === "GET" && p === "/api/journal/summary") return json(journalSummary(app, accountId));
    if (req.method === "GET" && p === "/api/seasons") return json(listSeasons(app.repo, accountId));
    if (req.method === "GET" && p === "/api/anarchy") {
      // Series history (read from SplatNet) and the rank total (calculated, from your value or a promotion won).
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 10) || 10));
      const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset") ?? 0) || 0));
      const rows = app.repo.allMatches({ accountId });
      const { items, current } = anarchySeries(rows);
      const start = readRankStart(app.repo.getMeta(`anarchyStart:${accountId}`));
      const now = new Date();
      const progress = rankProgress(rows, start, now, readGaps(app.repo.getMeta(`anarchyGaps:${accountId}`)));
      const projection = rankProjection(rows, progress);
      // insights=1 (the Series page, 1.3.11): where points come from, promotions, past seasons and the rank goal.
      const goal = readRankGoal(app.repo.getMeta(`anarchyGoal:${accountId}`), now);
      const weapon = (l: ReturnType<typeof pointsBy>[number]) => ({ ...l, name: loc.name("weapon", l.id, l.name), img: loc.img("weapon", l.id) });
      const insights = url.searchParams.get("insights") === "1"
        ? {
          byRule: pointsBy(rows, "rule", now),
          byWeapon: pointsBy(rows, "weapon", now).slice(0, 8).map(weapon),
          promotions: promotions(rows).slice(0, 12),
          seasons: seasonSummaries(rows, now),
          goal,
          plan: goal ? goalPlan(progress, projection, goal.rank, now) : null,
        }
        : null;
      return json({
        total: items.length, items: items.slice(offset, offset + limit), current,
        start, progress, projection, insights, ranks: RANK_NAMES,
      });
    }
    if (p === "/api/anarchy/goal" && (req.method === "POST" || req.method === "DELETE")) {
      if (req.method === "DELETE") {
        app.repo.setMeta(`anarchyGoal:${accountId}`, "");
        return json({ ok: true });
      }
      const b = await body(req);
      if (typeof b.rank !== "string" || !RANK_NAMES.includes(b.rank)) return json({ code: "bad_request" }, 400);
      app.repo.setMeta(`anarchyGoal:${accountId}`, JSON.stringify({ rank: b.rank, at: new Date().toISOString() }));
      return json({ ok: true });
    }
    if (p === "/api/anarchy/start" && (req.method === "POST" || req.method === "DELETE")) {
      if (req.method === "DELETE") {
        app.repo.setMeta(`anarchyStart:${accountId}`, "");
        return json({ ok: true });
      }
      const b = await body(req);
      const points = Number(b.points);
      if (typeof b.rank !== "string" || !RANK_NAMES.includes(b.rank) || !Number.isInteger(points) || points < 0 || points > 9999) {
        return json({ code: "bad_request" }, 400);
      }
      const range = rankRange(b.rank)!;
      if (points < range.lo || points > range.hi) return json({ code: "out_of_range", lo: range.lo, hi: range.hi }, 400);
      app.repo.setMeta(`anarchyStart:${accountId}`, JSON.stringify({ rank: b.rank, points, at: new Date().toISOString() }));
      return json({ ok: true });
    }
    if (req.method === "GET" && p === "/api/trend") {
      const group = TREND_GROUPS.find((g) => g === url.searchParams.get("group")) ?? "x";
      const window = TREND_WINDOWS.find((w) => String(w) === url.searchParams.get("window")) ?? TREND_WINDOWS[0];
      const rule = (["turf", "zones", "tower", "rainmaker", "clams"] as Rule[]).find((r) => r === url.searchParams.get("rule")) ?? null;
      // 1.3.30: with a weapon chosen at the top, the curve and the season line follow its matches only.
      const weaponId = (url.searchParams.get("weaponId") ?? "").trim() || null;
      // 1.4: Series or Open alone, when the filter bar narrows Anarchy to one of them.
      const half = GROUPS[group]?.find((m) => m === url.searchParams.get("modes"));
      const rows = app.repo.allMatches({ accountId, ...(weaponId ? { weaponId } : {}), ...(half ? { modes: [half] } : {}) });
      return json({ ...rollingWinRate(rows, { group, rule, window, now: new Date() }), weaponId });
    }
    if (req.method === "GET" && p === "/api/week") {
      const period = PERIODS.find((x) => x === url.searchParams.get("period")) ?? "week";
      const offset = Math.min(period === "day" ? 366 : 52, Math.max(0, Math.round(Number(url.searchParams.get("offset") ?? 0)) || 0));
      const all = app.repo.allMatches({ accountId });
      const w = buildPeriod(all, app.settings().sessionGapMin, new Date(), period, offset, formScores(all));
      const records = buildRecords(all, app.settings().sessionGapMin).filter((r) => r.at >= w.from && r.at <= w.to);
      const stage = <T extends { stageId: string; stageName: string }>(m: T) => ({ ...m, stageName: loc.name("stage", m.stageId, m.stageName), stageImg: loc.img("stage", m.stageId) });
      return json({
        ...w,
        offset,
        maps: { best: w.maps.best.map(stage), worst: w.maps.worst.map(stage) },
        calendar: w.calendar?.map((d) => ({ ...d, weaponName: d.weaponId ? loc.name("weapon", d.weaponId, d.weaponName ?? "") : null })) ?? null,
        weapons: w.weapons.map((x) => ({ ...x, weaponName: loc.name("weapon", x.weaponId, x.weaponName), weaponImg: loc.img("weapon", x.weaponId) })),
        seriesPower: w.seriesPower ? { ...w.seriesPower, weaponName: loc.name("weapon", w.seriesPower.weaponId, w.seriesPower.weaponName) } : null,
        year: w.year ? { ...w.year, map: w.year.map ? stage(w.year.map) : null } : null,
        records,
        defis: period === "week" ? weekDone(app.repo, accountId, weekStart(new Date(), offset)) : null,
      });
    }
    if (req.method === "GET" && p === "/api/achievements") return json(achPayload(app.repo, accountId, loc, app.settings().sessionGapMin, app.settings().lang));
    if (req.method === "GET" && p === "/api/achievements/card") {
      const card = achCard((url.searchParams.get("ids") ?? "").split(",").slice(0, 20), app.settings().lang);
      return card ? json(card) : json({ code: "not_found" }, 404);
    }
    if (req.method === "POST" && p === "/api/achievements/seen") {
      seenAch(app.repo, accountId);
      return json({ ok: true });
    }
    // 1.9.1: the week's challenges, the season, mastery, the game's badges, the forecast and the ghost.
    if (req.method === "GET" && p === "/api/challenges") return json(weekPayload(app.repo, accountId, loc, app.settings().sessionGapMin, app.settings().lang));
    if (req.method === "POST" && p === "/api/challenges/swap") {
      const i = Number((await body(req)).index);
      if (!Number.isInteger(i) || !swapDefi(app.repo, accountId, i, app.settings().sessionGapMin)) return json({ code: "no_swap" }, 409);
      return json(weekPayload(app.repo, accountId, loc, app.settings().sessionGapMin, app.settings().lang));
    }
    if (req.method === "GET" && p === "/api/season") return json(seasonPayload(app.repo, accountId, app.settings().sessionGapMin, app.settings().lang));
    if (req.method === "GET" && p === "/api/mastery") return json(masteryPayload(app.repo, accountId, loc));
    if (req.method === "GET" && p === "/api/badges") return json(badgesPayload(app.repo, accountId, loc, app.settings().xRegion));
    if (req.method === "GET" && p === "/api/badges/stars") {
      const f = badgeStarPayload(app.repo, accountId, loc, Number(url.searchParams.get("n")));
      return f ? json(f) : json({ code: "not_found" }, 404);
    }
    if (req.method === "GET" && p === "/api/badges/family") {
      const f = badgeFamilyPayload(app.repo, accountId, app.settings().lang, app.settings().xRegion, url.searchParams.get("id") ?? "");
      return f ? json(f) : json({ code: "not_found" }, 404);
    }
    if (req.method === "GET" && p === "/api/forecast") {
      const now = new Date(), rows = app.repo.allMatches({ accountId }), slots = app.schedules.all(now);
      const on = (mode: string) => slots.find((s) => s.mode === mode && Date.parse(s.start) <= now.getTime() && Date.parse(s.end) > now.getTime())?.rule ?? null;
      const next = usualContext(rows, (g) => on(g === "x" ? "x" : g === "anarchy" ? "anarchy_series" : "turf"), now);
      return json(forecastPayload(rows, app.settings().sessionGapMin, now, next, loc, app.settings().lang));
    }
    if (req.method === "GET" && p === "/api/ghost") return json(ghostPayload(app.repo.allMatches({ accountId }), new Date(), app.settings().lang));
    if (req.method === "GET" && p === "/api/records") {
      return json(buildRecords(app.repo.allMatches({ accountId }), app.settings().sessionGapMin).map((r) => ({
        ...r, weaponName: r.weaponId ? loc.name("weapon", r.weaponId, r.weaponName ?? "") : null,
      })));
    }
    if (req.method === "GET" && p === "/api/mode-summary") {
      const g = url.searchParams.get("group") ?? "x";
      if (!["x", "anarchy", "turf", "private"].includes(g)) return json({ code: "bad_group" }, 400);
      const sum = buildModeSummary(app.repo, accountId, g as ModeGroupId, new Date());
      if (sum.seriesPower) sum.seriesPower.weaponName = loc.name("weapon", sum.seriesPower.weaponId, sum.seriesPower.weaponName);
      return json(sum);
    }
    const patches = app.settings().patches;
    if (req.method === "GET" && p === "/api/analysis") {
      const a = analysisPayload(app.repo, parseFilters(url, accountId, patches), loc, patches, parseFilters(url, accountId));
      // Weapons on the rise in your division's Top 500 (1.3.15), from the stored daily counts, next to your record.
      const region = app.settings().xRegion;
      const rise = risingWeapons(
        (["zones", "tower", "rainmaker", "clams"] as const).map((rule) => ({
          rule, state: readJsonSafe<MetaState>(app.repo.getMeta(`top500meta:${region}:${rule}`)),
        })),
        a.matchups.enemies,
        a.matchups.overall?.rate ?? null,
      );
      const rising = {
        region, since: rise.since,
        list: rise.list.slice(0, 8).map((w) => ({ ...w, weaponName: loc.name("weapon", w.weaponId, w.weaponName), weaponImg: loc.img("weapon", w.weaponId) })),
      };
      const crowns = {
        ...a.crowns,
        players: a.crowns.players.slice(0, 20).map((c) => ({ ...c, ...crownsAt(app, { ...c, uid: c.id.startsWith("n:") ? null : c.id }, c.last, true) })),
      };
      return json({ ...a, crowns, rising });
    }
    // 1.4: one weapon of the matchups map in detail, under the same filters.
    if (req.method === "GET" && p === "/api/matchup") {
      const f = parseFilters(url, accountId, patches);
      const side = url.searchParams.get("side") === "allies" ? "allies" : "enemies";
      const stages = new Map(app.repo.allMatches(f).map((m) => [m.key, { stageId: m.stageId, stageName: m.stageName }]));
      const d = matchupDetail(app.repo.teamRows(f), stages, url.searchParams.get("other") ?? "", side);
      return json({ ...d, stages: d.stages.map((s) => ({ ...s, stageName: loc.name("stage", s.stageId, s.stageName) })) });
    }
    if (req.method === "GET" && p === "/api/builds") {
      const g = (k: string) => url.searchParams.get(k);
      return json(buildsPayload(app.repo, parseFilters(url, accountId, patches), loc, { weaponId: g("weaponId"), view: g("view"), a: g("a"), b: g("b"), rule: g("rule"), group: g("group") ?? "all" }));
    }
    if (req.method === "GET" && p === "/api/builds/trial") return json({ trial: trialNow(app.repo, accountId, loc) });
    // À retenir (1.3.25): the findings that matter most under the Analysis filters, and what unlocks soon.
    if (req.method === "GET" && p === "/api/insights") {
      return json(insightsPayload(app.repo, parseFilters(url, accountId, patches), loc, app.settings().sessionGapMin));
    }
    // 1.5: the match review. The causes are what the player saw in the game's replay; the phone may send them too.
    if (req.method === "GET" && p === "/api/deaths") {
      const rows = app.repo.allMatches(parseFilters(url, accountId, patches)), reviews = readDeaths(app.repo.getMeta(deathsKey(accountId)));
      const now = new Date();
      return json({
        ...deathSummary(rows, reviews), cue: app.repo.getMeta(cueKey(accountId)) ?? "",
        todo: toReview(rows, reviews, app.repo.digests(accountId)).map((m) => ({ ...withReplay(localizeRow(m, loc), patches, now), reviewed: m.reviewed })),
      });
    }
    const death = /^\/api\/deaths\/([\w-]+)$/.exec(p);
    if (death) {
      const m = app.repo.getMatch(accountId, death[1]);
      if (!m) return json({ code: "not_found" }, 404);
      const lost = m.players.find((x) => x.isSelf)?.deaths ?? 0;
      if (req.method === "POST") {
        saveDeaths(app.repo, accountId, m.key, cleanCauses((await body(req)).causes, lost), new Date().toISOString());
        app.checkAchievements(accountId);
      }
      else if (req.method !== "GET") return json({ code: "bad_request" }, 405);
      const lm = withReplay({ ...localizeMatch(m, loc) }, patches);
      return json({
        key: m.key, playedAt: m.playedAt, mode: m.mode, rule: m.rule, stageName: lm.stageName, outcome: m.outcome, myScore: m.myScore, theirScore: m.theirScore,
        replayCode: m.replayCode, replay: lm.replay, deaths: lost, causes: readDeaths(app.repo.getMeta(deathsKey(accountId)))[m.key]?.c ?? [],
        next: toReview(app.repo.allMatches({ accountId }), readDeaths(app.repo.getMeta(deathsKey(accountId))), app.repo.digests(accountId)).find((x) => x.key !== m.key)?.key ?? null,
      });
    }
    if (req.method === "POST" && p === "/api/cue") {
      app.repo.setMeta(cueKey(accountId), cleanCue((await body(req)).text));
      return json({ text: app.repo.getMeta(cueKey(accountId)) });
    }
    // 1.5: the marks the player writes on their time line. The same mode, rule and weapon as the page, every season.
    if (req.method === "GET" && p === "/api/marks") {
      const { from: _from, to: _to, ...f } = parseFilters(url, accountId, patches);
      return json(markPeriods(app.repo.allMatches(f), readMarks(app.repo.getMeta(marksKey(accountId))), new Date()));
    }
    const mark = /^\/api\/marks(?:\/([\w-]+))?$/.exec(p);
    if (mark && (req.method === "POST" || req.method === "PUT" || req.method === "DELETE")) {
      const all = readMarks(app.repo.getMeta(marksKey(accountId))), id = mark[1];
      if (req.method !== "POST" && !all.some((m) => m.id === id)) return json({ code: "not_found" }, 404);
      const next = req.method === "DELETE" ? null : cleanMark(await body(req), new Date());
      if (req.method !== "DELETE" && !next) return json({ code: "bad_mark" }, 400);
      if (req.method === "POST" && all.length >= MAX_MARKS) return json({ code: "too_many" }, 400);
      const list = req.method === "DELETE" ? all.filter((m) => m.id !== id)
        : req.method === "PUT" ? all.map((m) => (m.id === id ? { ...m, ...next! } : m)) : [...all, { id: crypto.randomUUID(), ...next! }];
      app.repo.setMeta(marksKey(accountId), JSON.stringify(list));
      return json({ ok: true });
    }
    // 1.5: the trial that marks the matches by itself.
    const trial = /^\/api\/trials(?:\/([\w-]+))?$/.exec(p);
    if (trial) {
      const read = () => readTrials(app.repo.getMeta(trialsKey(accountId)));
      const write = (l: ReturnType<typeof read>) => app.repo.setMeta(trialsKey(accountId), JSON.stringify(l));
      if (req.method === "POST" && trial[1] === "stop") write(stopTrial(read(), new Date()));
      else if (req.method === "POST" && !trial[1]) {
        const t = cleanTrial(await body(req));
        if (!t) return json({ code: "bad_trial" }, 400);
        write(startTrial(read(), t, new Date(), crypto.randomUUID()));
      } else if (req.method === "DELETE" && trial[1]) write(read().filter((x) => x.id !== trial[1]));
      else if (req.method !== "GET") return json({ code: "not_found" }, 404);
      const rows = app.repo.allMatches({ accountId });
      const names = new Map(rows.map((m) => [m.weaponId, m.weaponName]));
      const list = read().map((x) => ({ ...trialReport(rows, x), weaponName: x.weaponId ? loc.name("weapon", x.weaponId, names.get(x.weaponId) ?? "") : null }));
      return json({ current: list.find((x) => !x.to) ?? null, past: list.filter((x) => x.to).reverse() });
    }
    if (req.method === "GET" && p === "/api/goals") return json(goalsPayload(app.repo, accountId));
    if (req.method === "POST" && p === "/api/goals") {
      saveGoals(app.repo, accountId, await body(req));
      app.checkAchievements(accountId);
      return json(goalsPayload(app.repo, accountId));
    }
    // 1.5: getting ready for a set: the maps of the tournament and, with an opponent, what they played against you.
    if (p === "/api/team/prep" && (req.method === "GET" || req.method === "POST")) {
      if (req.method === "POST") savePrep(app.repo, accountId, await body(req));
      const d = prepPayload(app.repo, accountId, loc, { team: Number(url.searchParams.get("team")) || null, opponent: url.searchParams.get("opponent") });
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    if (req.method === "GET" && p === "/api/team") {
      const tid = url.searchParams.get("team");
      const d = teamPayload(app.repo, accountId, loc, tid ? Number(tid) || -1 : null, url.searchParams.get("rule"));
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    // 1.9.4: a team found in the scrims, a new start, an arrival: the player's answer; or a new start of their own.
    if (req.method === "POST" && p === "/api/team/news") {
      const b = await body(req), r = answerNews(app.repo, accountId, { id: String(b?.id), yes: b?.yes === true, name: typeof b?.name === "string" ? b.name : undefined, event: typeof b?.event === "string" ? b.event : undefined });
      return r ? json(r) : json({ code: "not_found" }, 404);
    }
    // 1.9.4: the team with a player and without them; on trial or not. Kept on this PC, never sent to Discord.
    if (p === "/api/team/player" && (req.method === "GET" || req.method === "POST")) {
      const b = req.method === "POST" ? await body(req) : null, tid = Number(b?.team ?? url.searchParams.get("team")), id = String(b?.id ?? url.searchParams.get("id"));
      if (b && !setTrial(app.repo, accountId, tid, id, b.on === true)) return json({ code: "not_found" }, 404);
      const d = playerInTeam(app.repo, accountId, tid, id);
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    const again = /^\/api\/teams\/(\d+)\/restart$/.exec(p);
    if (again && req.method === "POST") {
      const b = await body(req), team = readTeam(app.repo, accountId, b), id = team ? restart(app.repo, accountId, Number(again[1]), team, String(b?.from ?? "")) : null;
      return id == null ? json({ code: "bad_request" }, 400) : json({ id });
    }
    const teamId = /^\/api\/teams(?:\/(\d+))?$/.exec(p);
    if (teamId && (req.method === "POST" || req.method === "PUT")) {
      const team = readTeam(app.repo, accountId, await body(req));
      if (!team) return json({ code: "bad_request", message: "name" }, 400);
      const id = app.repo.saveTeam(accountId, teamId[1] ? Number(teamId[1]) : null, team);
      return id == null ? json({ code: "not_found" }, 404) : json({ id });
    }
    if (teamId?.[1] && req.method === "DELETE") {
      forget(app.repo, accountId, Number(teamId[1]));
      return app.repo.deleteTeam(accountId, Number(teamId[1])) ? json({ ok: true }) : json({ code: "not_found" }, 404);
    }
    const teamSet = /^\/api\/team\/sets\/([^/]+)$/.exec(p);
    if (req.method === "GET" && teamSet) {
      let id = "";
      try {
        id = decodeURIComponent(teamSet[1]);
      } catch { /* bad escape: not found */ }
      const d = id ? setPayload(app.repo, accountId, id, loc, app.settings().patches) : null;
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    const oppSheet = /^\/api\/team\/opponents\/([^/]+)$/.exec(p);
    if (req.method === "GET" && oppSheet) {
      const d = opponentSheet(app.repo, accountId, decodeURIComponent(oppSheet[1]), loc);
      return d ? json(d) : json({ code: "not_found" }, 404);
    }
    if (req.method === "POST" && p === "/api/team/opponents") {
      const b = await body(req);
      return nameOpponent(app.repo, accountId, String(b.id ?? ""), String(b.name ?? ""))
        ? json({ ok: true })
        : json({ code: "not_found" }, 404);
    }
    // 1.6: the studio: OBS, the set on air, the caster's page.
    if (p === "/api/studio" || p.startsWith("/api/studio/")) {
      return await studioRoute(app, accountId, req, url, { port, remote: !!opts.readOnly }, () => body(req)) ?? json({ code: "not_found" }, 404);
    }
    // 1.9.5: the player's recordings and what was read on them.
    if (/^\/api\/(videos|films?|watched)(\/|$)/.test(p)) {
      return await filmRoute(app, accountId, req, url, { remote: !!opts.readOnly, filters: () => parseFilters(url, accountId, patches) }, () => body(req)) ?? json({ code: "not_found" }, 404);
    }
    if (p === "/api/weapon-map" || /^\/api\/map-book(\/|$)/.test(p)) return await mapRoute(app, accountId, req, url, () => parseFilters(url, accountId, app.settings().patches), () => body(req)) ?? json({ code: "not_found" }, 404);
    if (p === "/api/pros" || p.startsWith("/api/pros/")) return await proRoute(app, accountId, req, url, !!opts.readOnly, () => body(req)) ?? json({ code: "not_found" }, 404);
    if (p === "/api/boards" || p.startsWith("/api/boards/")) return await boardRoute(app, accountId, req, url, !!opts.readOnly, () => body(req)) ?? json({ code: "not_found" }, 404);
    if (p === "/api/live" || p.startsWith("/api/live/")) return await liveRoute(app, accountId, req, url, !!opts.readOnly, () => body(req)) ?? json({ code: "not_found" }, 404);
    if (p === "/api/phone" && (req.method === "GET" || req.method === "POST")) {
      if (req.method === "POST") {
        const b = await body(req);
        savePhone(app.repo, { enabled: b.enabled === undefined ? undefined : !!b.enabled, newKey: !!b.newKey });
      }
      let error: string | null = null;
      await app.phone?.apply().catch((e) => (error = e instanceof Deno.errors.AddrInUse ? "port_in_use" : String(e)));
      const ph = readPhone(app.repo);
      return json({
        enabled: ph.enabled,
        running: !!app.phone?.running,
        error,
        links: ph.enabled ? lanAddresses().map((ip) => `http://${ip}:${PHONE_PORT}/?k=${ph.key}`) : [],
      });
    }
    if (req.method === "GET" && p === "/api/overlay") {
      const x = app.schedules.current(new Date()).find((sl) => sl.mode === "x");
      app.studio.seen(req.headers.get("user-agent"), url.searchParams.get("v"));
      return json({ ...overlayPayload(app, accountId, loc, (x?.rule as Rule | undefined) ?? null), version: APP_VERSION });
    }
    if (req.method === "GET" && p === "/api/mini") return json(miniPayload(app, accountId, loc));
    if (req.method === "GET" && p === "/api/discord") return json(publicDiscord(readDiscord(app.repo)));
    if (req.method === "POST" && p === "/api/discord") {
      const d = saveDiscord(app.repo, await body(req));
      return d ? json(publicDiscord(d)) : json({ code: "bad_webhook" }, 400);
    }
    if (req.method === "POST" && p === "/api/discord/test") {
      try {
        const r = await postTest(app.repo, accountId, app.settings().sessionGapMin, app.settings().lang, loc);
        return r === "ok" ? json({ ok: true }) : json({ code: r }, 400);
      } catch (e) {
        return json({ code: "discord_error", message: (e as Error).message }, 502);
      }
    }
    if (req.method === "GET" && p === "/api/export.csv") {
      const ql = url.searchParams.get("lang");
      const lang = ql ? appLangOf(ql) : app.settings().lang;
      const rows = app.repo.allMatches(parseFilters(url, accountId, app.settings().patches)).map((m) => localizeRow(m, loc));
      return new Response(matchesCsv(rows, lang), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": `attachment; filename="SPLATS-matchs-${new Date().toISOString().slice(0, 10)}.csv"`,
          "cache-control": "no-store",
        },
      });
    }
    // 1.3.15: matches missed between two syncs (each SplatNet list keeps its latest 50), the last 90 days.
    if (req.method === "GET" && p === "/api/missed") {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      return json({ items: readMissed(app.repo.getMeta(`missed:${accountId}`)).filter((g) => g.to >= since).reverse() });
    }
    // 1.3.15: the copy of the weekly backup off the PC (OneDrive, a USB key).
    if (req.method === "GET" && p === "/api/backup/copy") return json(app.backupCopy());
    if (req.method === "POST" && p === "/api/backup/copy") {
      const b = await body(req);
      const r = await app.setBackupCopyDir(typeof b.dir === "string" ? b.dir : null);
      return r.error ? json({ code: r.error }, 400) : json({ ...app.backupCopy() });
    }
    if (req.method === "POST" && p === "/api/backup/copy/now") {
      const r = await app.copyBackupNow();
      return json({ ...r, ...app.backupCopy() }, r.ok ? 200 : 500);
    }
    // 1.9.4: an old history from another program: a file at a time, then kept or not, and taken back if need be.
    if (p === "/api/import" && req.method === "GET") return json(app.importer.state(accountId));
    if (p === "/api/import" && req.method === "POST") {
      if (Number(req.headers.get("content-length") ?? 0) > MAX_BACKUP_BYTES) return json({ code: "too_big" }, 413);
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > MAX_BACKUP_BYTES) return json({ code: "too_big" }, 413);
      return json(await app.importer.add(accountId, { name: (url.searchParams.get("name") ?? "?").slice(0, 120), bytes }));
    }
    if (p === "/api/import/clear" && req.method === "POST") {
      app.importer.clear();
      return json({ ok: true });
    }
    if (p === "/api/import/keep" && req.method === "POST") return json(await app.importer.keep(accountId));
    if (p === "/api/import/undo" && req.method === "POST") return json(await app.importer.undo(accountId));
    if (req.method === "GET" && p === "/api/backup") {
      return new Response(await app.backup() as Uint8Array<ArrayBuffer>, {
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": `attachment; filename="${backupName()}"`,
          "cache-control": "no-store",
        },
      });
    }
    if (req.method === "POST" && p === "/api/restore") {
      const len = Number(req.headers.get("content-length") ?? 0);
      if (len > MAX_BACKUP_BYTES) return json({ code: "too_big" }, 413);
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > MAX_BACKUP_BYTES) return json({ code: "too_big" }, 413);
      try {
        return json(await app.restore(bytes));
      } catch (e) {
        if (e instanceof BackupError) return json({ code: "bad_backup", message: e.message }, 400);
        throw e;
      }
    }
    if (req.method === "GET" && p === "/api/alerts") return json(app.repo.recentAlerts(accountId, 10));
    if (req.method === "GET" && p === "/api/weapons") return json(weaponList(app.repo, accountId, loc));
    if (req.method === "GET" && p === "/api/best-nine") return json(bestNineOf(app.repo, accountId, loc));
    if (req.method === "GET" && p === "/api/duo") return json(duoOf(app.repo, accountId));
    if (req.method === "POST" && p === "/api/duo/duel") return setDuel(app.repo, accountId, await body(req)) ? json(duoOf(app.repo, accountId)) : json({ code: "bad_request" }, 400);
    if (req.method === "POST" && p === "/api/friends/watch") {
      const b = await req.json().catch(() => null);
      if (!b || typeof b.id !== "string" || !b.id || b.id.length > 200) return json({ code: "bad_request" }, 400);
      return json({ watched: app.setFriendWatch(b.id, !!b.on) });
    }
    if (req.method === "GET" && p === "/api/friends") {
      try {
        const f = await app.friends();
        const watched = new Set(app.friendWatch());
        return json({ at: f.at, friends: friendsWithRecords(app.repo, accountId, f.friends).map((x) => ({ ...x, watched: watched.has(x.id) })) });
      } catch (e) {
        app.log.debug("friend list unavailable", e);
        return json({ code: "friends_unavailable" }, 502);
      }
    }
    if (req.method === "GET" && p === "/api/players") return json(searchPlayers(app.repo, accountId, url.searchParams.get("q") ?? ""));
    const player = /^\/api\/players\/(.+)$/.exec(p);
    if (req.method === "GET" && player) {
      let id = "";
      try {
        id = decodeURIComponent(player[1]);
      } catch { /* bad escape: not found */ }
      const d = id ? playerDetail(app.repo, accountId, id, loc) : null;
      if (!d) return json({ code: "not_found" }, 404);
      const c = d.lastCrown;
      const info = c ? app.crownOf(c.name, c.nameId, c.at, { uid: d.id }) : null;
      if (c && !info) app.ensureCrowns([{ name: c.name, nameId: c.nameId, playedAt: c.at, uid: d.id }]).catch(() => {});
      // 1.3.16: never crowned in your matches, but in this season's top 500 SPLATS read: that rank (no date).
      // 1.9.9: this season's rank first; else what they were, without a rank.
      const today = new Date().toISOString();
      const now = app.crownOf(d.name, d.nameId, today, { ownSeason: true, uid: d.id }), past = app.pastCrownOf(d.name, d.nameId, today, d.id);
      return json({ ...d, crown: c || now || past ? { at: c?.at ?? null, info: now ?? (past || info?.previous ? null : info), past } : null });
    }
    if (req.method === "GET" && p === "/api/xp") {
      const rule = url.searchParams.get("rule") as Rule;
      if (!RULES.includes(rule)) return json({ code: "bad_rule" }, 400);
      const f = parseFilters(url, accountId, app.settings().patches);
      return json(buildXpSeries(app.repo, accountId, rule, { from: f.from, to: f.to }));
    }
    if (req.method === "GET" && p === "/api/x/stakes") {
      // What an X set is worth now, from all your X matches (every season: "the same moment" spans them).
      return json(setStakes(app.repo.allMatches({ accountId, modes: ["x"] }), new Date()));
    }
    // 1.4: the sets of a season per rule, for Match X: its curve has one point per set, its list one line.
    if (req.method === "GET" && p === "/api/x/sets") {
      const f = parseFilters(url, accountId, app.settings().patches);
      const sets = xSetList(app.repo.allMatches({ ...f, modes: ["x"], rules: undefined }));
      return json({
        rules: Object.fromEntries((["zones", "tower", "rainmaker", "clams"] as const).map((rule) => {
          const mine = sets.filter((x) => x.rule === rule);
          const ranked = mine.filter((x) => !x.placement);
          const powers = ranked.flatMap((x) => [x.before, x.after]).filter((v): v is number => v != null);
          return [rule, {
            start: powers[0] ?? null, now: powers[powers.length - 1] ?? null, peak: powers.length ? Math.max(...powers) : null,
            sets: mine.map((x) => ({ ...x, matches: x.matches.map((m) => ({ ...m, stageName: loc.name("stage", m.stageId, m.stageName) })) })),
          }];
        })),
      });
    }
    // 1.9.4: what may be shown at the opening, once.
    const card = () => ({ repo: app.repo, accountId, loc, slots: app.schedules.all(new Date()), patches: app.settings().patches, region: app.settings().xRegion, now: new Date() });
    if (req.method === "GET" && p === "/api/openers") {
      const s = app.sync?.status();
      return json(!s?.lastSyncAt ? { wait: true } : s.state === "auth_broken" ? {} : openersPayload(card()));
    }
    if (req.method === "POST" && p === "/api/openers/seen") {
      markOpened(app.repo, accountId, await body(req));
      return json({ ok: true });
    }
    if (req.method === "GET" && p === "/api/patch-notes") return json(patchCard(card()));
    if (req.method === "POST" && p === "/api/remind") {
      const b = await body(req);
      return json({ ok: addReminder(app.repo, { mode: String(b?.mode), rule: String(b?.rule), start: String(b?.start) }, app.schedules.all(new Date()), new Date()) });
    }
    // 1.9.4: the first evening, once the matches SplatNet still had are in.
    if (req.method === "GET" && p === "/api/first-facts") {
      const facts = firstFacts(app.repo.allMatches({ accountId }), app.repo.teamRows({ accountId }));
      return json({ facts: facts.map((f) => f.kind === "deaths" ? { ...f, weaponName: loc.name("weapon", f.weaponId, f.weaponName), weaponImg: loc.img("weapon", f.weaponId) } : f) });
    }
    if (req.method === "GET" && p === "/api/why") return json(behind(app.repo, parseFilters(url, accountId, app.settings().patches)));
    if (req.method === "GET" && p === "/api/matches") {
      const f = parseFilters(url, accountId, app.settings().patches);
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
      const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
      const now = new Date(), patches = app.settings().patches;
      return json({
        total: app.repo.countMatches(f),
        items: app.repo.listMatches(f, { limit, offset }).map((m) => withReplay(localizeRow(m, loc), patches, now)),
      });
    }
    // 1.8: private battles as lines of text, for a caster who watched them (studio/result.ts).
    if (req.method === "GET" && p === "/api/results") {
      const keys = (url.searchParams.get("keys") ?? "").split(",").filter(Boolean).slice(0, 12), d = dict(app.settings().lang), out: string[] = [];
      for (const m of keys.map((k) => app.repo.getMatch(accountId, k))) {
        const r = m ? resultOf(m) : null;
        if (r) out.push(`${[loc.name("stage", r.stageId, m!.stageName), d.rules[r.rule], r.score.every((x) => x !== null) ? r.score.join(" – ") : null].filter(Boolean).join(" · ")}\n${await packResult(r)}`);
      }
      return out.length ? json({ text: out.join("\n") }) : json({ code: "not_found" }, 404);
    }
    const mmr = /^\/api\/matches\/([\w-]+)\/mmr$/.exec(p);
    if (req.method === "POST" && mmr) {
      const value = Number((await body(req)).value);
      try {
        app.repo.setMmr(accountId, mmr[1], value);
      } catch (e) {
        if (e instanceof RangeError) return json({ code: "bad_value", message: e.message }, 400);
        throw e;
      }
      return json({ ok: true });
    }
    // 1.9.4: the matches before and after this one, in the list it was opened from; among all of them when it is not in it.
    const near = /^\/api\/matches\/([\w-]+)\/around$/.exec(p);
    if (req.method === "GET" && near) {
      const here = app.repo.around(parseFilters(url, accountId, app.settings().patches), near[1]), r = here ?? app.repo.around({ accountId }, near[1]);
      if (!r) return json({ code: "not_found" }, 404);
      return json({ ...r, listed: !!here, items: r.items.map((m) => ({ ...m, stageName: loc.name("stage", m.stageId, m.stageName) })) });
    }
    const one = /^\/api\/matches\/([\w-]+)$/.exec(p);
    if (req.method === "GET" && one) {
      const m = app.repo.getMatch(accountId, one[1]);
      if (!m) return json({ code: "not_found" }, 404);
      const journal = app.repo.journal(accountId).find((j) => j.target === `match:${m.key}`) ?? null;
      const lm = localizeMatch(m, loc);
      // Crowned players (1.3.15): their division and rank; one not found yet sends SPLATS to read the top 500.
      // 1.3.16: also a player the game showed without a crown but who is in the top 500 of the match's season.
      const players = lm.players.map((p) => {
        const c = crownsAt(app, p, m.playedAt, p.crown);
        return { ...p, crownInfo: c.info, crownPast: c.past };
      });
      const unknown = players.filter((p) => p.crown && !p.crownInfo).map((p) => ({ name: p.name, nameId: p.nameId, playedAt: m.playedAt, uid: p.uid }));
      if (unknown.length) app.ensureCrowns(unknown).catch(() => {});
      // "Why this match" (1.3.15): against your usual with the weapon on the rule, its mark from the form score.
      const history = app.repo.allMatches({ accountId });
      const story = matchStory(m, history, formScores(history).get(m.key) ?? null);
      return json({ ...withReplay({ ...lm, players }, app.settings().patches), journal, story });
    }
    if (req.method === "GET" && p === "/api/health") return json(await health(app, url.searchParams.has("ask") && !opts.readOnly));
    if (req.method === "GET" && p === "/api/diagnostics") {
      const zip = await buildDiagnostics({
        paths: app.paths, repo: app.repo, archive: app.archive, accountId, status: app.sync?.status() ?? null, version: app.version,
        about: { kind: url.searchParams.get("kind"), note: url.searchParams.get("note"), page: url.searchParams.get("page"), error: url.searchParams.get("error"), cameFrom: app.cameFrom() },
      });
      return new Response(zip as Uint8Array<ArrayBuffer>, {
        headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="SPLATS-diagnostic.zip"' },
      });
    }
    return json({ code: "not_found" }, 404);
  } catch (e) {
    if (e instanceof LoginError) return json({ code: e.code }, e.code === "unknown_account" ? 404 : 400);
    if (e instanceof SourceError) {
      app.log.error("source error in API", e);
      return json({ code: `source_${e.kind}`, message: e.message, cause: causeOf(e) }, 502);
    }
    app.log.error(`API ${req.method} ${p} failed`, e);
    return json({ code: "internal" }, 500);
  }
}

function readJsonSafe<T>(raw: string | null): T | null {
  try {
    return raw ? JSON.parse(raw) as T : null;
  } catch {
    return null;
  }
}

export async function startServer(opts: { app: App; basePort?: number }): Promise<{ port: number; close(): Promise<void> }> {
  const base = opts.basePort ?? DEFAULT_PORT;
  for (let port = base; port < base + PORT_RANGE; port++) {
    try {
      const server = Deno.serve({ hostname: "127.0.0.1", port, onListen: () => {} }, (req) => handle(req, opts.app, port));
      await Deno.writeTextFile(join(opts.app.paths.run, "port"), `${port}\n`);
      const phone = new PhoneServer(opts.app, port);
      opts.app.phone = phone;
      await phone.apply().catch((e) => console.error("phone access not started:", e));
      return {
        port,
        close: async () => {
          // What stays open would keep the server open: the pages that follow the studio or the voice, the program that hears.
          opts.app.studio.dropPages();
          opts.app.voiceRoom.close();
          opts.app.micro.close();
          let timer: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([Promise.all([server.shutdown(), phone.stop()]), new Promise((r) => (timer = setTimeout(r, 5000)))]); // an update never waits for good
          clearTimeout(timer);
        },
      };
    } catch (e) {
      if (e instanceof Deno.errors.AddrInUse) continue;
      throw e;
    }
  }
  throw new Error(`No free port between ${base} and ${base + PORT_RANGE - 1}`);
}
