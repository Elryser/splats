// Real SplatnetSource over the vendored s3si.ts (GPL-3.0). Loaded with a dynamic import so that tests and --demo
// never need deno.land / jsr modules.
import { dirname } from "node:path";
import { Profile, type State } from "../../vendor/s3si/src/state.ts";
import { SealedElsewhere, StateFile } from "./state_file.ts";
import type { Vault } from "../vault.ts";
import { DEFAULT_ENV, type Env } from "../../vendor/s3si/src/env.ts";
import { type getBulletToken, loginSteps } from "../../vendor/s3si/src/iksm.ts";
import { Splatnet3 } from "../../vendor/s3si/src/splatnet3.ts";
import { BattleListType, type RespMap, type VarsMap } from "../../vendor/s3si/src/types.ts";
import { GameFetcher } from "../../vendor/s3si/src/GameFetcher.ts";
import { Queries, WEB_VIEW_VERSION } from "../../vendor/s3si/src/constant.ts";
import type { Logger } from "../log.ts";
import { type RawProfile, type RawReplay, SourceError, type SplatnetSource, stopsAll, type VsInfo } from "./source.ts";
import { cachedWebViewVersion, candidateIds, queryAttempts, resolveQueryHash } from "./query_hash.ts";
import {
  parseProfileExtras,
  parseStageRecords,
  keyPaths,
  parseFriends,
  parseWeaponRecords,
  parseXRankingChunk,
  parseSeriesState,
  parseXSeasons, withOlderSeasons,
  type RankedRule,
  type RawStageRecord,
  type RawFriend,
  type RawWeaponRecord,
  type RawXRanking,
  RULE_SUFFIX,
  type XRankingEntry,
  type XRankingSeasonInfo,
  type XRegion,
} from "./records.ts";
import { classify } from "./classify.ts";
import { outdated, WebApp } from "./web_app.ts";
import { type AppLang, splatnetLang } from "../lang.ts";
import { NXAPI_CLIENT_ID } from "../config.ts";
import { nxapiClientFor } from "./nxapi_client.ts";
export { classify };

/** Puts SPLATS's own nxapi-auth client id in the stored state once config.ts sets one. */
async function useOwnNxapiClient(profile: Profile): Promise<void> {
  const want = nxapiClientFor(profile.state.nxapiClientId, NXAPI_CLIENT_ID);
  if (want !== profile.state.nxapiClientId) await profile.writeState({ ...profile.state, nxapiClientId: want });
}

function envFor(log: Logger): Env {
  const needLogin = () => Promise.reject(new SourceError("auth", "Nintendo login required"));
  return {
    prompts: { promptLogin: needLogin, prompt: needLogin },
    logger: {
      debug: (...m) => log.debug(m.map(String).join(" ")),
      log: (...m) => log.info(m.map(String).join(" ")),
      warn: (...m) => log.warn(m.map(String).join(" ")),
      error: (...m) => log.error(m.map(String).join(" ")),
    },
    newFetcher: DEFAULT_ENV.newFetcher,
  };
}

class Splatnet3Plus extends Splatnet3 {
  /** Every query and the sign-in follow SplatNet when Nintendo updates it (web_app.ts). */
  constructor(o: { profile: Profile; env: Env }, private web: WebApp) {
    super(o);
  }
  protected override webViewVersion() {
    return this.web.version;
  }
  protected override request<Q extends Queries>(query: Q, ...rest: VarsMap[Q]): Promise<RespMap[Q]> {
    return this.web.ask(query, (id, version) => this.requestWith(id, rest?.[0] ?? {}, version)) as Promise<RespMap[Q]>;
  }
  override async bulletTokenOf(o: Parameters<typeof getBulletToken>[0]) {
    try {
      return await super.bulletTokenOf(o);
    } catch (e) {
      const version = outdated(e) ? await this.web.newVersion() : null;
      if (!version) throw e;
      return await super.bulletTokenOf({ ...o, webViewVersion: version });
    }
  }
  // deno-lint-ignore no-explicit-any
  rawQuery(hash: string, variables?: Record<string, unknown>, webViewVersion: string | null = null): Promise<any> {
    return this.requestWith(hash, variables ?? {}, webViewVersion);
  }
  historyRecord() {
    return this.request(Queries.HistoryRecordQuery);
  }
}

export class S3siSource implements SplatnetSource {
  private profile: Profile;
  private splatnet: Splatnet3Plus;
  private web: WebApp;
  private fetcher: GameFetcher | null = null;
  private ready: Promise<void>;
  lang: AppLang;

  constructor(private opts: { stateFile: string; vault: Vault | null; log: Logger; cacheDir: string; lang?: AppLang }) {
    this.lang = opts.lang ?? "en-US";
    const env = envFor(opts.log);
    this.profile = new Profile({ stateBackend: new StateFile(opts.stateFile, opts.vault), env });
    this.web = new WebApp({
      cacheDir: opts.cacheDir, builtIn: WEB_VIEW_VERSION, names: Queries, log: opts.log,
      fetchText: async (u) => await (await fetch(u, { signal: AbortSignal.timeout(30_000) })).text(),
    });
    this.splatnet = new Splatnet3Plus({ profile: this.profile, env }, this.web);
    this.ready = Deno.mkdir(dirname(opts.stateFile), { recursive: true }).then(() => this.profile.readState())
      .then(() => useOwnNxapiClient(this.profile));
  }

  /** Current-season X Power, X measurement and Anarchy Series in progress, Anarchy power (best effort). */
  private async seasonState(): Promise<Partial<RawProfile>> {
    const out: Partial<RawProfile> = {};
    const RULES: Record<string, "zones" | "tower" | "rainmaker" | "clams"> = {
      AREA: "zones", LOFT: "tower", GOAL: "rainmaker", CLAM: "clams",
    };
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    try {
      // deno-lint-ignore no-explicit-any
      const x: any = await this.splatnet.getXBattleHistories();
      const sum = x?.xBattleHistories?.summary;
      if (sum) {
        out.xCurrent = {
          zones: num(sum.xPowerAr?.lastXPower),
          tower: num(sum.xPowerLf?.lastXPower),
          rainmaker: num(sum.xPowerGl?.lastXPower),
          clams: num(sum.xPowerCl?.lastXPower),
        };
      }
      // deno-lint-ignore no-explicit-any
      const m = (x?.xBattleHistories?.historyGroups?.nodes ?? []).map((g: any) => g?.xMatchMeasurement)
        // deno-lint-ignore no-explicit-any
        .find((mm: any) => mm?.state === "INPROGRESS");
      // Placement (isInitial) counts up to maxInitialBattleCount; after it, sets end at maxWinCount / maxLoseCount.
      const rule = m ? RULES[m.vsRule?.rule] ?? "zones" : "zones";
      out.xMeasuring = m && m.isInitial !== false
        ? { rule, wins: m.winCount ?? 0, losses: m.loseCount ?? 0, max: m.maxInitialBattleCount ?? 5 }
        : null;
      out.xSet = m && m.isInitial === false
        ? { rule, wins: m.winCount ?? 0, losses: m.loseCount ?? 0, maxWins: m.maxWinCount ?? 3, maxLosses: m.maxLoseCount ?? 3 }
        : null;
    } catch (e) {
      this.opts.log.debug("X history summary unavailable", e);
    }
    try {
      out.series = parseSeriesState(await this.splatnet.getBankaraBattleHistories());
      // The Open power is not in this list (only in each match's details): taken from the matches instead.
    } catch (e) {
      this.opts.log.debug("Anarchy history unavailable", e);
    }
    return out;
  }

  setLang(lang: AppLang) {
    this.lang = lang;
  }

  /** The last step of the sign-in alone, for the self-check of the package (selfcheck.ts). */
  bulletToken(o: { webServiceToken: string; userLang: string; userCountry: string }): Promise<string> {
    return this.splatnet.bulletTokenOf({ ...o, env: envFor(this.opts.log) });
  }

  /** s3si sends state.userLang as Accept-Language; keep it equal to the app language. */
  private async applyLang() {
    const want = splatnetLang(this.lang);
    if (this.profile.state.userLang === want) return;
    await this.profile.writeState({ ...(this.profile.state as never as State), userLang: want });
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      await this.ready;
      await this.applyLang();
      return await fn();
    } catch (e) {
      throw classify(e);
    }
  }

  getProfile(): Promise<RawProfile> {
    return this.call(async () => {
      // deno-lint-ignore no-explicit-any
      const r: any = await this.splatnet.historyRecord();
      const p = r.currentPlayer;
      const h = r.playHistory;
      const url = (x: unknown) => {
        const u = (x as { url?: unknown } | null | undefined)?.url;
        return typeof u === "string" ? u : null;
      };
      // deno-lint-ignore no-explicit-any
      const xr = (x: any) => (x ? { power: x.power ?? null, rank: x.rank ?? null, season: x.rankUpdateSeasonName ?? null } : undefined);
      const tc = p?.nameplate?.background?.textColor;
      const hex = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
      const extra = await this.seasonState();
      return {
        name: p?.name ?? "",
        nameId: p?.nameId ?? "",
        byname: p?.byname ?? undefined,
        level: h?.rank ?? null,
        iconUrl: url(p?.userIcon),
        udemae: h?.udemae ?? null,
        udemaeMax: h?.udemaeMax ?? null,
        winCountTotal: h?.winCountTotal ?? null,
        paintPointTotal: h?.paintPointTotal ?? null,
        gameStartTime: h?.gameStartTime ?? null,
        extras: parseProfileExtras(h),
        xMax: { zones: xr(h?.xMatchMaxAr), tower: xr(h?.xMatchMaxLf), rainmaker: xr(h?.xMatchMaxGl), clams: xr(h?.xMatchMaxCl) },
        // deno-lint-ignore no-explicit-any
        frequentWeapons: (h?.frequentlyUsedWeapons ?? []).map((w: any) => ({ id: w.id, name: w.name, img: url(w.image) })),
        ...extra,
        nameplate: p?.nameplate
          ? {
            bg: url(p.nameplate.background?.image),
            text: tc ? `#${hex(tc.r)}${hex(tc.g)}${hex(tc.b)}` : null,
            // deno-lint-ignore no-explicit-any
            badges: [0, 1, 2].map((i) => url((p.nameplate.badges ?? [])[i]?.image as any)),
          }
          : null,
      };
    });
  }

  listBattleIds(): Promise<string[]> {
    return this.call(async () => {
      // A fresh fetcher per sync run, so Anarchy / X history groups are re-read.
      this.fetcher = new GameFetcher({ splatnet: this.splatnet, state: this.profile.state as never });
      return await this.splatnet.getAllBattleList();
    });
  }

  latestBattleIds(): Promise<string[]> {
    return this.call(async () => await this.splatnet.getBattleList(BattleListType.Latest));
  }

  fetchBattle(id: string): Promise<VsInfo> {
    return this.call(async () => {
      this.fetcher ??= new GameFetcher({ splatnet: this.splatnet, state: this.profile.state as never });
      return (await this.fetcher.fetch("VsInfo", id)) as unknown as VsInfo;
    });
  }

  /** Runs a query by name; when every id is refused, once more with what the web app says today (1.9.3). */
  // deno-lint-ignore no-explicit-any
  private async named(name: string, variables?: Record<string, unknown>): Promise<any> {
    const known = async () => `${await this.idOf(name)} ${await cachedWebViewVersion(this.opts.cacheDir)}`, before = await known();
    try {
      return await this.byName(name, variables);
    } catch (e) {
      if (!(e instanceof SourceError) || e.kind !== "upstream" || !(await this.web.reread()) || await known() === before) throw e;
      return await this.byName(name, variables);
    }
  }

  private async idOf(name: string): Promise<string | null> {
    try {
      return await resolveQueryHash(name, async (u) => await (await fetch(u)).text(), this.opts.cacheDir);
    } catch (e) {
      this.opts.log.debug(`web app unreadable, ${name} uses known ids`, e);
      return null;
    }
  }

  /** The id read from the web app first, then the known fallbacks. */
  // deno-lint-ignore no-explicit-any
  private async byName(name: string, variables?: Record<string, unknown>): Promise<any> {
    const resolved = await this.idOf(name);
    const ids = candidateIds(name, resolved);
    if (!ids.length) throw new SourceError("upstream", `${name} id not found in the SplatNet web app`);
    const webVer = await cachedWebViewVersion(this.opts.cacheDir);
    let last: unknown = null;
    for (const [id, ver] of queryAttempts(ids, resolved, webVer)) {
      try {
        return await this.splatnet.rawQuery(id, variables, ver);
      } catch (e) {
        const c = classify(e);
        if (stopsAll(c)) throw c;
        last = e;
      }
    }
    const err = classify(last);
    throw new SourceError(err.kind, `${name}: ${err.message}`);
  }

  getWeaponRecords(): Promise<RawWeaponRecord[]> {
    return this.call(async () => {
      const data = await this.named("WeaponQuery");
      const out = parseWeaponRecords(data);
      if (!out.length) this.opts.log.warn("weapon page: no weapon found", { keys: keyPaths(data).join(" ") });
      return out;
    });
  }

  getFriends(): Promise<RawFriend[]> {
    return this.call(async () => parseFriends(await this.named("FriendListQuery")));
  }

  getStageRecords(): Promise<RawStageRecord[]> {
    return this.call(async () => parseStageRecords(await this.named("StageRecordQuery")));
  }

  private xSeasonLists = new Map<XRegion, { at: number; seasons: (XRankingSeasonInfo & { current: boolean })[] }>();

  /** The division's X Ranking seasons, current first; asked once an hour. */
  private async xSeasonList(region: XRegion): Promise<(XRankingSeasonInfo & { current: boolean })[]> {
    const cached = this.xSeasonLists.get(region);
    if (cached && Date.now() - cached.at < 3600_000) return cached.seasons;
    const seasons = withOlderSeasons(parseXSeasons(await this.named("XRankingQuery", { region })));
    if (!seasons.length) throw new SourceError("upstream", "XRankingQuery: no season in the response");
    this.xSeasonLists.set(region, { at: Date.now(), seasons });
    return seasons;
  }

  getXSeasons(region: XRegion): Promise<(XRankingSeasonInfo & { current: boolean })[]> {
    return this.call(() => this.xSeasonList(region));
  }

  getXRanking(region: XRegion, rule: RankedRule, page: number, seasonId?: string): Promise<RawXRanking> {
    return this.call(async () => {
      const seasons = await this.xSeasonList(region);
      const found = seasonId ? seasons.find((s) => s.id === seasonId) : seasons.find((s) => s.current) ?? seasons[0];
      if (!found) throw new SourceError("upstream", `XRankingQuery: season ${seasonId} not listed`);
      const { current: _current, ...season } = found;
      const id = season.id;
      const refetch = `DetailTabViewXRanking${RULE_SUFFIX[rule]}RefetchQuery`;
      let chunk = parseXRankingChunk(
        page === 1
          ? await this.named("XRankingDetailQuery", { id })
          : await this.named(refetch, { cursor: null, first: 25, id, page }),
        rule,
      );
      const byRank = new Map<number, XRankingEntry>();
      for (const e of chunk.entries) byRank.set(e.rank, e);
      // 100 players per page, 25 per request.
      for (let i = 0; i < 6 && chunk.hasNext && chunk.endCursor && byRank.size < 100; i++) {
        chunk = parseXRankingChunk(await this.named(refetch, { cursor: chunk.endCursor, first: 25, id, page }), rule);
        for (const e of chunk.entries) byRank.set(e.rank, e);
      }
      return { ...season, region, rule, page, entries: [...byRank.values()].sort((a, b) => a.rank - b.rank) };
    });
  }

  getWeaponTops(region: XRegion, rule: RankedRule): Promise<RawXRanking> {
    return this.call(async () => {
      const seasons = await this.xSeasonList(region);
      const { current: _current, ...season } = seasons.find((s) => s.current) ?? seasons[0];
      const id = season.id;
      const refetch = `DetailTabViewWeaponTops${RULE_SUFFIX[rule]}RefetchQuery`;
      // The first block comes with the season node; the rest, 25 at a time (one player per weapon).
      let chunk = parseXRankingChunk(await this.named("XRankingDetailQuery", { id }), rule, "weaponTops");
      const seen = new Map<string, XRankingEntry>();
      const add = (c: typeof chunk) => {
        for (const e of c.entries) seen.set(`${e.weaponId ?? ""}:${e.rank}`, e);
      };
      add(chunk);
      for (let i = 0; i < 10 && chunk.hasNext && chunk.endCursor; i++) {
        chunk = parseXRankingChunk(await this.named(refetch, { cursor: chunk.endCursor, first: 25, id, page: 1 }), rule, "weaponTops");
        add(chunk);
      }
      if (!seen.size) this.opts.log.warn(`weapon tops ${region} ${rule}: none in the response`);
      return { ...season, region, rule, page: 1, entries: [...seen.values()].sort((a, b) => a.rank - b.rank) };
    });
  }

  /** Once per version: asks a query Nintendo has not documented and writes what came back in the log. */
  probe(name: string, variables: Record<string, unknown> = {}): Promise<string> {
    return this.call(async () => {
      try {
        const data = await this.named(name, variables);
        return `${name}: answered, fields ${JSON.stringify(keyPaths(data)).slice(0, 2000)}`;
      } catch (e) {
        return `${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 2000);
      }
    });
  }

  listReplays(): Promise<RawReplay[]> {
    return this.call(async () => {
      const data = await this.named("ReplayQuery");
      const nodes = data?.replays?.nodes;
      if (!Array.isArray(nodes)) {
        const keys = data && typeof data === "object" ? Object.keys(data).join(",") : typeof data;
        throw new SourceError("upstream", `ReplayQuery: unexpected response (keys: ${keys})`);
      }
      return (nodes as { replayCode?: string; historyDetail?: { id?: string; playedTime?: string } | null }[])
        .filter((n) => typeof n?.replayCode === "string" && n.replayCode)
        .map((n) => ({
          code: n.replayCode!,
          battleId: n.historyDetail?.id ?? null,
          playedTime: n.historyDetail?.playedTime ?? null,
        }));
    });
  }
}

/** Step 1 of the Nintendo login: the URL the player opens in the browser. */
export async function startLogin(): Promise<{ url: string; verifier: string }> {
  try {
    const r = await loginSteps(DEFAULT_ENV);
    return { url: r.url, verifier: r.authCodeVerifier };
  } catch (e) {
    throw classify(e);
  }
}

/** Step 2: the "Select this account" link pasted by the player. Stores the session token and the nxapi consent. */
export async function finishLogin(stateFile: string, verifier: string, callbackUrl: string, vault: Vault | null): Promise<void> {
  try {
    const { sessionToken } = await loginSteps(DEFAULT_ENV, { authCodeVerifier: verifier, login: callbackUrl.trim() });
    await Deno.mkdir(dirname(stateFile), { recursive: true });
    const file = new StateFile(stateFile, vault);
    // The sign-in of another PC, brought with a copied folder: this new one takes its place.
    await file.read().catch((e) => e instanceof SealedElsewhere ? Deno.remove(stateFile) : null);
    const profile = new Profile({ stateBackend: file });
    await profile.readState();
    await profile.writeState({
      ...profile.state,
      nxapiClientId: nxapiClientFor(profile.state.nxapiClientId, NXAPI_CLIENT_ID),
      nxapiConsent: true,
      loginState: { sessionToken },
    } as never);
  } catch (e) {
    throw classify(e);
  }
}
