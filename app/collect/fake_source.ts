import { demoWeaponTops, demoXRanking, demoXSeasons, type FixtureSet } from "../demo/fixtures.ts";
import type { RankedRule, RawFriend, RawStageRecord, RawWeaponRecord, RawXRanking, XRegion } from "./records.ts";
import { type RawProfile, type RawReplay, SourceError, type SourceErrorKind, type SplatnetSource, type VsInfo } from "./source.ts";
import { matchKey } from "./match_key.ts";
import type { AppLang } from "../lang.ts";

/** SplatnetSource backed by generated fixtures: used by tests and by --demo. */
export class FakeSource implements SplatnetSource {
  fetchCount = 0;
  lang: AppLang = "en-US";
  failReplays = false;
  private failures: { kind: SourceErrorKind; left: number; says: string } | null = null;
  private byKey = new Map<string, VsInfo>();

  constructor(private fx: FixtureSet) {
    for (const [id, v] of fx.battles) this.byKey.set(matchKey(id), v);
  }

  setLang(lang: AppLang) {
    this.lang = lang;
  }

  failNext(kind: SourceErrorKind, times: number, says = `simulated ${kind} failure`) {
    this.failures = { kind, left: times, says };
  }

  private maybeFail() {
    if (this.failures && this.failures.left > 0) {
      this.failures.left--;
      throw new SourceError(this.failures.kind, this.failures.says);
    }
  }

  /** How many times the profile was asked (tests: a full sync asks it, a light check does not). */
  profileCalls = 0;

  getProfile(): Promise<RawProfile> {
    this.profileCalls++;
    this.maybeFail();
    return Promise.resolve(structuredClone(this.fx.profile));
  }

  listBattleIds(): Promise<string[]> {
    this.maybeFail();
    const l = this.fx.lists;
    return Promise.resolve([...l.latest, ...l.regular, ...l.bankara, ...l.x, ...l.event, ...l.private]);
  }

  latestCalls = 0;
  latestBattleIds(): Promise<string[]> {
    this.maybeFail();
    this.latestCalls++;
    return Promise.resolve([...this.fx.lists.latest]);
  }

  fetchBattle(id: string): Promise<VsInfo> {
    this.fetchCount++;
    const v = this.byKey.get(matchKey(id));
    if (!v) return Promise.reject(new SourceError("upstream", "unknown battle"));
    return Promise.resolve(structuredClone(v));
  }

  getWeaponRecords(): Promise<RawWeaponRecord[]> {
    this.maybeFail();
    return Promise.resolve(structuredClone(this.fx.weaponRecords));
  }

  getFriends(): Promise<RawFriend[]> {
    this.maybeFail();
    return Promise.resolve(structuredClone(this.fx.friends ?? []));
  }

  getStageRecords(): Promise<RawStageRecord[]> {
    this.maybeFail();
    return Promise.resolve(structuredClone(this.fx.stageRecords));
  }

  getXRanking(region: XRegion, rule: RankedRule, page: number, seasonId?: string): Promise<RawXRanking> {
    this.maybeFail();
    return Promise.resolve(demoXRanking(region, rule, page, seasonId));
  }

  getXSeasons(region: XRegion) {
    this.maybeFail();
    return Promise.resolve(demoXSeasons(region));
  }

  getWeaponTops(region: XRegion, rule: RankedRule): Promise<RawXRanking> {
    this.maybeFail();
    return Promise.resolve(demoWeaponTops(region, rule));
  }

  probe(name: string): Promise<string> {
    return Promise.resolve(`demo: ${name} not asked`);
  }

  listReplays(): Promise<RawReplay[]> {
    if (this.failReplays) return Promise.reject(new SourceError("upstream", "replay query hash unknown"));
    return Promise.resolve(structuredClone(this.fx.replays));
  }
}
