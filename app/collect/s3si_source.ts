// Real SplatnetSource over the vendored s3si.ts (GPL-3.0). Loaded with a dynamic import so that tests and --demo
// never need deno.land / jsr modules.
import { dirname } from "node:path";
import { FileStateBackend, Profile, type State } from "../../vendor/s3si/src/state.ts";
import { DEFAULT_ENV, type Env } from "../../vendor/s3si/src/env.ts";
import { loginSteps } from "../../vendor/s3si/src/iksm.ts";
import { Splatnet3 } from "../../vendor/s3si/src/splatnet3.ts";
import { GameFetcher } from "../../vendor/s3si/src/GameFetcher.ts";
import { Queries } from "../../vendor/s3si/src/constant.ts";
import type { Logger } from "../log.ts";
import { type RawProfile, type RawReplay, SourceError, type SplatnetSource, type VsInfo } from "./source.ts";
import { resolveQueryHash } from "./query_hash.ts";
import { classify } from "./classify.ts";
import { type AppLang, splatnetLang } from "../lang.ts";
export { classify };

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
  // deno-lint-ignore no-explicit-any
  rawQuery(hash: string): Promise<any> {
    // deno-lint-ignore no-explicit-any
    return (this.request as any)(hash);
  }
  historyRecord() {
    return this.request(Queries.HistoryRecordQuery);
  }
}

export class S3siSource implements SplatnetSource {
  private profile: Profile;
  private splatnet: Splatnet3Plus;
  private fetcher: GameFetcher | null = null;
  private ready: Promise<void>;
  lang: AppLang;

  constructor(private opts: { stateFile: string; log: Logger; cacheDir: string; lang?: AppLang }) {
    this.lang = opts.lang ?? "en";
    const env = envFor(opts.log);
    this.profile = new Profile({ stateBackend: new FileStateBackend(opts.stateFile), env });
    this.splatnet = new Splatnet3Plus({ profile: this.profile, env });
    this.ready = Deno.mkdir(dirname(opts.stateFile), { recursive: true }).then(() => this.profile.readState());
  }

  setLang(lang: AppLang) {
    this.lang = lang;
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
        xMax: { zones: xr(h?.xMatchMaxAr), tower: xr(h?.xMatchMaxLf), rainmaker: xr(h?.xMatchMaxGl), clams: xr(h?.xMatchMaxCl) },
        // deno-lint-ignore no-explicit-any
        frequentWeapons: (h?.frequentlyUsedWeapons ?? []).map((w: any) => ({ id: w.id, name: w.name, img: url(w.image) })),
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

  fetchBattle(id: string): Promise<VsInfo> {
    return this.call(async () => {
      this.fetcher ??= new GameFetcher({ splatnet: this.splatnet, state: this.profile.state as never });
      return (await this.fetcher.fetch("VsInfo", id)) as unknown as VsInfo;
    });
  }

  listReplays(): Promise<RawReplay[]> {
    return this.call(async () => {
      const hash = await resolveQueryHash("ReplayQuery", async (u) => await (await fetch(u)).text(), this.opts.cacheDir);
      if (!hash) throw new SourceError("upstream", "ReplayQuery id not found in the SplatNet web app");
      const data = await this.splatnet.rawQuery(hash);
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
export async function finishLogin(stateFile: string, verifier: string, callbackUrl: string): Promise<void> {
  try {
    const { sessionToken } = await loginSteps(DEFAULT_ENV, { authCodeVerifier: verifier, login: callbackUrl.trim() });
    await Deno.mkdir(dirname(stateFile), { recursive: true });
    const profile = new Profile({ stateBackend: new FileStateBackend(stateFile) });
    await profile.readState();
    await profile.writeState({ ...profile.state, nxapiConsent: true, loginState: { sessionToken } } as never);
  } catch (e) {
    throw classify(e);
  }
}

export async function isLoggedIn(stateFile: string): Promise<boolean> {
  try {
    const s = JSON.parse(await Deno.readTextFile(stateFile));
    return typeof s?.loginState?.sessionToken === "string" && s.loginState.sessionToken !== "null";
  } catch {
    return false;
  }
}
