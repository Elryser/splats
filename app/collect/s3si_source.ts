// Real SplatnetSource over the vendored s3si.ts (GPL-3.0). Loaded with a dynamic import so that tests and --demo
// never need deno.land / jsr modules.
import { dirname } from "node:path";
import { FileStateBackend, Profile } from "../../vendor/s3si/src/state.ts";
import { DEFAULT_ENV, type Env } from "../../vendor/s3si/src/env.ts";
import { loginSteps } from "../../vendor/s3si/src/iksm.ts";
import { Splatnet3 } from "../../vendor/s3si/src/splatnet3.ts";
import { GameFetcher } from "../../vendor/s3si/src/GameFetcher.ts";
import { APIError } from "../../vendor/s3si/src/APIError.ts";
import { Queries } from "../../vendor/s3si/src/constant.ts";
import type { Logger } from "../log.ts";
import { type RawProfile, type RawReplay, SourceError, type SplatnetSource, type VsInfo } from "./source.ts";
import { resolveQueryHash } from "./query_hash.ts";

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

export function classify(e: unknown): SourceError {
  if (e instanceof SourceError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof APIError) {
    const status = e.response?.status;
    if (status === 401 || status === 403 || status === 406) return new SourceError("auth", `SplatNet HTTP ${status}`);
    return new SourceError("upstream", `SplatNet HTTP ${status}`);
  }
  if (/nxapi|token|login|session|consent|406/i.test(msg)) return new SourceError("auth", msg);
  if (e instanceof TypeError || /timed? ?out|network|dns|connect|ECONN|sending request/i.test(msg)) {
    return new SourceError("network", msg);
  }
  return new SourceError("upstream", msg);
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

  constructor(private opts: { stateFile: string; log: Logger; cacheDir: string }) {
    const env = envFor(opts.log);
    this.profile = new Profile({ stateBackend: new FileStateBackend(opts.stateFile), env });
    this.splatnet = new Splatnet3Plus({ profile: this.profile, env });
    this.ready = Deno.mkdir(dirname(opts.stateFile), { recursive: true }).then(() => this.profile.readState());
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      await this.ready;
      return await fn();
    } catch (e) {
      throw classify(e);
    }
  }

  getProfile(): Promise<RawProfile> {
    return this.call(async () => {
      const r = await this.splatnet.historyRecord();
      const p = r.currentPlayer;
      const icon = p?.userIcon?.url;
      return {
        name: p?.name ?? "",
        nameId: p?.nameId ?? "",
        byname: p?.byname ?? undefined,
        level: r.playHistory?.rank ?? null,
        iconUrl: typeof icon === "string" ? icon : null,
        udemae: r.playHistory?.udemae ?? null,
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
      const nodes: { replayCode?: string; historyDetail?: { id?: string } }[] = data?.replays?.nodes ?? [];
      return nodes
        .filter((n) => n.replayCode && n.historyDetail?.id)
        .map((n) => ({ code: n.replayCode!, battleId: n.historyDetail!.id! }));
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
