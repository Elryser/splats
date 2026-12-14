// Pure formatting helpers (no DOM). French uses U+202F before % and a real minus sign U+2212.
// lang is a locale ("fr-FR", "ja-JP"…); the bare "fr" and "en" of SPLATS before 0.8 still work.
const LEGACY = { fr: "fr-FR", en: "en-US" };
const locale = (lang) => LEGACY[lang] ?? lang ?? "fr-FR";

export function fmtNum(v, digits = 0, lang = "fr") {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(v)
    .replace(/ /g, " ");
}

export function fmtPct(rate, lang = "fr") {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "—";
  const n = Math.round(rate * 100);
  const loc = locale(lang);
  if (loc.startsWith("fr")) return `${n} %`;
  if (loc.startsWith("en")) return `${n}%`;
  return new Intl.NumberFormat(loc, { style: "percent", maximumFractionDigits: 0 }).format(n / 100).replace(/\u00a0/g, "\u202f");
}

export function fmtDelta(v, digits = 1, lang = "fr") {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (v === 0) return `±${fmtNum(0, digits, lang)}`;
  return (v > 0 ? "+" : "−") + fmtNum(Math.abs(v), digits, lang);
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function fmtDateTime(iso, lang = "fr") {
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale(lang), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function fmtTime(iso, lang = "fr") {
  return new Intl.DateTimeFormat(locale(lang), { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** A replay code as the game shows it, four groups of four (RRQA-2HTU-4QWC-73J0); null when there is none. */
export function fmtReplay(code) {
  const c = String(code ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase();
  return c ? c.match(/.{1,4}/g).join("-") : null;
}

/** A list read in columns, top to bottom then the next column; the first columns take the extra item (1.3.16). */
export function splitColumns(list, n) {
  const per = Math.ceil(list.length / n);
  const out = [];
  for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
  return out;
}
