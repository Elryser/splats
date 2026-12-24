// Driving SPLATS by voice (1.9.2): what a sentence orders, from its pieces (words.ts). "ouvre les builds avec le calibre
// deux mille" is [open] [Builds] [.52 Gal]. The simple orders ("descends") are sentences of lang/*.json ("do.…"). Pure: the
// window does it (pilot.js), or the engine (conversation.ts).
import type { Filter, Reading } from "./meaning.ts";
import type { Span } from "./words.ts";
import { between, VERB_LAST } from "./understand.ts";

export type Order =
  | { do: "open"; page: string; f: Filter }
  /** The last match, the one before, the last won or lost; `f`: among these. */
  | { do: "match"; back: number; outcome: "win" | "loss" | null; f: Filter }
  | { do: "history"; outcome: "win" | "loss" | null; f: Filter }
  | { do: "filter"; f: Filter; all: ("modes" | "seasons" | "weapons")[] }
  | { do: "clear" }
  | { do: "click"; name: string }
  | { do: "number"; n: number }
  | { do: "search"; q: string }
  | { do: "set"; what: string; on: boolean }
  | { do: "theme"; theme: string }
  | { do: "lang"; lang: string }
  /** 0: no more goal. */
  | { do: "goal"; n: number | null; f: Filter }
  | { do: "mark"; name: string }
  | { do: "where"; what: string };
export type Ordered = { order: Order; score: number };

/** `text`: as it was heard, for what must be searched or clicked as it is. `spans`: its pieces, those of orders with them. */
export function readOrder(text: string, r: Reading, spans: Span[], weigh: (w: string) => number): Ordered | null {
  const { units } = r, all = (kind: string) => spans.flatMap((s) => s.is.filter(([k]) => k === kind).map(([, v]) => ({ v, s }))), one = (kind: string) => all(kind)[0];
  const go = Object.fromEntries(["open", "click", "filter", "clear", "filters", "on", "off", "set", "search", "number", "goal", "mark", "where", "page"].map((k) => [k, one(`go.${k}`)])) as Record<string, { v: string; s: Span } | undefined>;
  const theme = one("themeName"), lang = one("lang"), setting = one("setting"), page = one("page"), n = one("n");
  const used = new Set<Span>(), take = (...l: ({ s: Span } | undefined)[]) => l.forEach((x) => x && used.add(x.s));
  const filters = spans.filter((s) => s.is.some(([k, v]) => ["rule", "map", "weapon", "mode", "last.n"].includes(k) || (k.startsWith("w.") && v === "")));
  const how = (order: Order): Ordered => {
    let got = 0, sum = 0;
    units.forEach((u, i) => {
      const w = weigh(u);
      sum += w;
      if ([...used].some((s) => i >= s.from && i < s.to)) got += w;
    });
    return { order, score: sum ? got / sum : 0 };
  };
  // Where the verb comes last ("マンタマリアを検索して"), what it is about comes before it, with a small word of its own.
  const last = VERB_LAST.test(text), ends = (s: Span) => last && s.from > 0 && units.slice(s.to).every((u) => weigh(u) < 1);
  /** What an order is about, as it was heard. */
  const about = (s: Span) => (ends(s) ? between(text, 0, s.from).replace(/\s*(という|って|を|で|に|は|が|の|을|를|에서|은|는)$/u, "").trim() : between(text, s.to));
  /** Whether a verb is at the place of an order's. */
  const leads = (s: Span, most = 1) => s.from <= most || ends(s);
  const has = Object.keys(r.f).length > 0, free = (o: Order): Ordered => ({ order: o, score: 0.95 });

  if (go.where && leads(go.where.s, 2)) {
    const what = about(go.where.s);
    if (what) return { order: { do: "where", what }, score: 0.8 };
  }
  if (go.search && leads(go.search.s)) {
    const q = about(go.search.s);
    if (q) return free({ do: "search", q });
  }
  if (go.number && n && (n.s.from >= go.number.s.to ? units.length - n.s.to === 0 : last && go.number.s.from === n.s.to && (units.length === go.number.s.to || go.click || go.open))) return take(go.number, n, go.click, go.open), how({ do: "number", n: Number(n.v) });
  if (go.click && leads(go.click.s)) {
    const name = about(go.click.s);
    if (name) return free({ do: "click", name });
  }
  if (go.mark && leads(go.mark.s) && about(go.mark.s)) return free({ do: "mark", name: about(go.mark.s) });
  if (go.goal && (go.clear || go.off) && !n && !one("big")) return take(go.goal, go.clear, go.off, ...filters.map((s) => ({ s }))), how({ do: "goal", n: 0, f: r.f.rule ? { rule: r.f.rule } : {} });
  if (go.goal && (go.set || n || one("big"))) {
    const v = [...all("big"), ...all("n")].map((x) => (take(x), Number(x.v))).find((x) => x >= 500 && x <= 5000) ?? null;
    if (v || go.set) return take(go.goal, go.set, ...filters.map((s) => ({ s }))), how({ do: "goal", n: v, f: r.f.rule ? { rule: r.f.rule } : {} });
  }
  if (theme && (go.set || go.open || go.on || one("theme"))) return take(theme, go.set, go.open, go.on, one("theme")), how({ do: "theme", theme: theme.v });
  if (one("theme") && (go.set || go.filter || go.open || go.on) && units.length < 7) return free({ do: "theme", theme: "" });
  if (lang && (go.set || go.open || go.filter)) return take(lang, go.set, go.open, go.filter), { ...how({ do: "lang", lang: lang.v }), score: 0.9 };
  if (setting && (go.on || go.off)) {
    // "enlève" turns off, "remets" on; a word may be in both lists: the sentence's first one decides.
    const on = go.on && (!go.off || go.on.s.from < go.off.s.from || go.on.s === go.off.s && !go.clear);
    return take(setting, go.on, go.off), how({ do: "set", what: setting.v, on: !!on });
  }
  const everything = (["modes", "seasons", "weapons"] as const).filter((k) => one(`all.${k}`));
  if (everything.length && (go.set || go.open || go.filter || go.clear)) return take(go.set, go.open, go.filter, go.clear, ...everything.map((k) => one(`all.${k}`))), how({ do: "filter", f: r.f, all: everything });
  if (go.clear && (go.filters || (has && !go.open))) return take(go.clear, go.filters, ...filters.map((s) => ({ s }))), how({ do: "clear" });

  const lost = one("m.loss"), won = one("m.win"), outcome = lost ? "loss" : won ? "win" : null, latest = one("a.last") ?? one("last"), prev = one("a.prev"), games = one("m.game"), sum = one("m.sum");
  take(...filters.map((s) => ({ s })), one("r.with"), one("r.against"));
  if (go.open) {
    // "Mes stats de la semaine" are in the week's report: the analysis takes no dates.
    const report = { day: "week/day-0", yesterday: "week/day-1", week: "week/week-0", lastweek: "week/week-1", month: "week/month-0", lastmonth: "week/month-1", season: "week/season-0", lastseason: "week/season-1" }[r.f.when as string];
    if (page?.v === "analysis" && report) return take(go.open, page), how({ do: "open", page: report, f: r.f });
    if (page?.v === "history" && (lost || won)) take(page);
    if (page && !lost && !won && !prev) {
      const other = spans.some((s) => s !== page.s && s.from > page.s.to && s.is.some(([k]) => k === "page"));
      if (!other) return take(go.open, page, latest, go.page), how({ do: "open", page: page.v, f: r.f });
    }
    if (latest || prev) return take(go.open, latest, prev, lost, won, games), how({ do: "match", back: prev ? 1 : 0, outcome, f: r.f });
    if (games || lost || won) return take(go.open, games, lost, won), how({ do: "history", outcome, f: r.f });
    if (sum && has) return take(go.open, sum), how({ do: "open", page: report ?? "analysis/perf", f: r.f });
  }
  if (has && (go.filter || go.set || go.open)) return take(go.filter, go.set, go.open, games), how({ do: "filter", f: r.f, all: [] });
  // "La méta": the name of a page alone is not an order, but may be a question.
  return null;
}
