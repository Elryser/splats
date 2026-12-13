// Weapons on the rise (1.3.15): the weapons whose share of your division's Top 500 grew since the last count a
// week old (or the previous season), next to your win % against them, the ones you lose to first.
import type { RankedRule } from "../collect/records.ts";
import type { MetaState } from "./top500.ts";
import type { WinRate } from "./stats.ts";

/** Share points (of the 500) a weapon must gain, and the matches of the 500 it must hold now. */
export const RISE_MIN = 0.01, RISE_HOLD = 5;
/** Matches against a weapon before your win % against it is judged. */
const JUDGE_MIN = 5, WORSE = 0.05;

export type Rise = { rule: RankedRule; share: number; prevShare: number; delta: number };
export type RisingWeapon = {
  weaponId: string;
  weaponName: string;
  rises: Rise[];
  /** Your record against it (the analysis filters apply), null when never met. */
  against: WinRate | null;
  /** Clearly under your overall win %. */
  worse: boolean;
};

export function risingWeapons(
  states: { rule: RankedRule; state: MetaState | null }[],
  enemies: { weaponId: string; n: number; wr: WinRate }[],
  overall: number | null,
) {
  const byWeapon = new Map<string, RisingWeapon>();
  const dates: string[] = [];
  for (const { rule, state } of states) {
    const prev = state?.previous;
    if (!state || !prev?.total || !state.current.total) continue;
    dates.push(prev.at);
    const before = new Map(prev.weapons.map((w) => [w.weaponId, w.n / prev.total]));
    for (const w of state.current.weapons) {
      const share = w.n / state.current.total, prevShare = before.get(w.weaponId) ?? 0;
      if (w.n < RISE_HOLD || share - prevShare < RISE_MIN) continue;
      const e = byWeapon.get(w.weaponId) ?? { weaponId: w.weaponId, weaponName: w.weaponName, rises: [], against: null, worse: false };
      e.rises.push({ rule, share: round3(share), prevShare: round3(prevShare), delta: round3(share - prevShare) });
      byWeapon.set(w.weaponId, e);
    }
  }
  const vs = new Map(enemies.map((e) => [e.weaponId, e]));
  const list = [...byWeapon.values()].map((w) => {
    const e = vs.get(w.weaponId);
    const against = e && e.n ? e.wr : null;
    const worse = !!against && against.n >= JUDGE_MIN && overall != null && against.rate != null && against.rate < overall - WORSE;
    return { ...w, rises: w.rises.sort((a, b) => b.delta - a.delta), against, worse };
  });
  const top = (w: RisingWeapon) => w.rises[0].delta;
  const since = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  return { since, list: list.sort((a, b) => Number(b.worse) - Number(a.worse) || top(b) - top(a)) };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
