// The Performance tab in one screen (1.4): the short answer of each tile, from the same figures as the full card a
// click opens, and with the same rule as everywhere (sure, not yet sure, not enough matches). Pure, so it is tested
// (tests/ui_perf_answers_test.ts); views/perf.js writes them.
import { cutOf, pairVerdict, REL_MIN, relVerdict, sumWr } from "./reliability.js";

/** One player in four does 25 %; under this gap, your share is the normal one. */
const SHARE = 0.25, SHARE_GAP = 0.015;
/** Matches the win factors need (app/analyze/factors.ts). */
const FACTORS_MIN = 60;
const KO_MIN = 5, LOSS_MIN = 5;

export function shareAnswer(share) {
  const out = [];
  if (share.kills - SHARE >= SHARE_GAP) out.push("moreKills");
  else if (SHARE - share.kills >= SHARE_GAP) out.push("lessKills");
  if (share.deaths - SHARE >= SHARE_GAP) out.push("moreDeaths");
  else if (SHARE - share.deaths >= SHARE_GAP) out.push("lessDeaths");
  return out.length ? out : ["even"];
}

export function factorAnswer(f) {
  if (!f.enough) return { kind: "need", have: f.n, need: FACTORS_MIN };
  const clear = f.factors.filter((x) => x.lo > 0 || x.hi < 0).sort((a, b) => Math.abs(b.coef) - Math.abs(a.coef))[0];
  return clear ? { kind: "clear", stat: clear.stat, up: clear.coef > 0 } : { kind: "none" };
}

/** word: "better", "worse", "same" (a small gap), "unsure" or "need"; kinds: the four win % added over the modes. */
export function decisiveAnswer(list) {
  const kinds = Object.fromEntries(["matchPoint", "elimination", "final", "other"].map((k) => [k, sumWr((list ?? []).map((d) => d.kinds[k]))]));
  const pressure = sumWr([kinds.matchPoint, kinds.elimination, kinds.final]);
  if (!pressure.n && !kinds.other.n) return null;
  const v = pairVerdict(pressure, kinds.other);
  const word = v === "few" ? "need" : v !== "unsure" ? v : Math.abs(pressure.rate - kinds.other.rate) < 0.05 ? "same" : "unsure";
  const sum = (k) => (list ?? []).reduce((a, d) => a + d[k], 0);
  return { word, kinds, pressure, setsWon: sum("setsWon"), setsLost: sum("setsLost") };
}

/** "ko" or "time" when 60 % of your losses go that way, else "even"; "need" under 5 losses, null without any. */
export function lossAnswer(p) {
  const c = p?.total;
  if (!c?.n) return null;
  if (c.n < LOSS_MIN) return "need";
  const ko = (c.koFast + c.koLate) / c.n;
  return ko >= 0.6 ? "ko" : ko <= 0.4 ? "time" : "even";
}

/** Knockouts taken per 30 seconds, from 0:00 to 5:00 (the last bin holds the overtime). */
export function koBins(koAt) {
  return Array.from({ length: 11 }, (_, i) => ({ from: i * 30, n: koAt.filter((s) => (i === 10 ? s >= 300 : s >= i * 30 && s < (i + 1) * 30)).length }));
}

/** The minute that holds the most knockouts, when it holds 40 % of them (5 knockouts at least). */
export function koAnswer(koAt) {
  if (koAt.length < KO_MIN) return { kind: "need", have: koAt.length, need: KO_MIN };
  let best = { a: 0, n: 0 };
  for (let a = 0; a < 5; a++) {
    const n = koAt.filter((s) => Math.min(4, Math.floor(s / 60)) === a).length;
    if (n > best.n) best = { a, n };
  }
  return best.n / koAt.length >= 0.4 ? { kind: "between", a: best.a, b: best.a + 1, n: best.n, of: koAt.length } : { kind: "spread" };
}

export function medalAnswer(objective) {
  const best = objective.filter((o) => o.matches >= REL_MIN && o.with > 0).sort((a, b) => b.with / b.matches - a.with / a.matches)[0];
  return best ? { rule: best.rule } : null;
}

export function patchAnswer(patches, avg) {
  const named = patches.filter((p) => p.version), cut = cutOf(named.map((p) => p.wr), avg);
  const sure = (v) => named.filter((p) => relVerdict(p.wr, avg, cut) === v).sort((a, b) => b.wr.n - a.wr.n)[0];
  const best = sure("better"), worst = sure("worse");
  return best ? { kind: "best", version: best.version } : worst ? { kind: "worst", version: worst.version } : { kind: "none" };
}
