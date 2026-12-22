// The thread of a session (1.4): wins minus losses, match after match, with its breaks, its rules and its runs, and
// the one thing that weighed on it. Pure, so it is tested (tests/ui_session_thread_test.ts); views/thread.js draws it.

/** A stop of this many minutes between two matches is a break (the lobby takes a few minutes by itself). */
const BREAK_MIN = 10;
/** Room a break takes, in matches. */
const BREAK_ROOM = 1.1;
const RUN_MIN = 3;

const sign = (m) => (m.outcome === "win" ? 1 : m.outcome === "loss" ? -1 : 0);

/**
 * points: { m, balance, x } (x from 0 to 1), oldest first; pauses: { after, min, x0, x1 } (after: the match before
 * it); segments: matches in a row on one rule of one mode; runs: the longest run of losses and of wins (3 or more).
 */
export function thread(matches) {
  const ms = [...matches].sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt));
  let at = 0, balance = 0;
  const raw = [], breaks = [];
  ms.forEach((m, i) => {
    if (i) {
      at += 1;
      const prev = ms[i - 1];
      const min = Math.round((Date.parse(m.playedAt) - Date.parse(prev.playedAt)) / 60_000 - (prev.durationSec ?? 0) / 60);
      if (min >= BREAK_MIN) {
        breaks.push({ after: i - 1, min, a: at - 0.5, b: at - 0.5 + BREAK_ROOM });
        at += BREAK_ROOM;
      }
    }
    balance += sign(m);
    raw.push({ m, balance, at });
  });
  const width = at + 1; // half a match of margin on each side
  const x = (v) => (v + 0.5) / width;
  const segments = [];
  ms.forEach((m, i) => {
    const s = segments[segments.length - 1];
    if (s && s.rule === m.rule && s.mode === m.mode) s.to = i;
    else segments.push({ rule: m.rule, mode: m.mode, from: i, to: i });
  });
  const best = {};
  let run = null;
  ms.forEach((m, i) => {
    const kind = m.outcome === "win" || m.outcome === "loss" ? m.outcome : null;
    if (!kind) return; // an exempted match does not cut a run
    if (run?.kind === kind) Object.assign(run, { to: i, n: run.n + 1 });
    else run = { kind, from: i, to: i, n: 1 };
    if (run.n >= RUN_MIN && run.n > (best[kind]?.n ?? 0)) best[kind] = { ...run };
  });
  return {
    points: raw.map((p) => ({ m: p.m, balance: p.balance, x: x(p.at) })),
    pauses: breaks.map((b) => ({ after: b.after, min: b.min, x0: x(b.a), x1: x(b.b) })),
    segments: segments.map((s) => ({ ...s, x0: x(raw[s.from].at - 0.45), x1: x(raw[s.to].at + 0.45) })),
    runs: [best.loss, best.win].filter(Boolean),
    hi: Math.max(0, ...raw.map((p) => p.balance)),
    lo: Math.min(0, ...raw.map((p) => p.balance)),
  };
}

const record = (points) => ({ w: points.filter((p) => p.m.outcome === "win").length, l: points.filter((p) => p.m.outcome === "loss").length });

/**
 * What weighed the most on the session: the longest break when 3 matches or more stand on each side, else the rule
 * (3 matches or more, not the whole session) that won or cost the most; null when nothing stands out. One evening
 * proves nothing: the page says so.
 */
export function counted(th) {
  const longest = [...th.pauses].sort((a, b) => b.min - a.min)[0];
  if (longest) {
    const before = record(th.points.slice(0, longest.after + 1)), after = record(th.points.slice(longest.after + 1));
    const gap = (r) => r.w / Math.max(1, r.w + r.l);
    if (before.w + before.l >= 3 && after.w + after.l >= 3 && Math.abs(gap(before) - gap(after)) >= 0.2) return { kind: "pause", min: longest.min, before, after };
  }
  const rules = [...new Set(th.points.map((p) => p.m.rule))].map((rule) => ({ kind: "rule", rule, ...record(th.points.filter((p) => p.m.rule === rule)) }));
  if (rules.length < 2) return null;
  const top = rules.filter((r) => r.w + r.l >= 3 && Math.abs(r.w - r.l) >= 2).sort((a, b) => Math.abs(b.w - b.l) - Math.abs(a.w - a.l))[0];
  return top ?? null;
}
