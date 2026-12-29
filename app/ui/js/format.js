// Pure formatting helpers (no DOM). French uses U+202F before % and a real minus sign U+2212.
// lang is a locale ("fr-FR", "ja-JP"…); the bare "fr" and "en" of SPLATS before 0.8 still work.
// Times of day follow the country of that locale (1.3.29): "23 h 30" in French, "11:30 PM" in the US, "23:30" in
// the UK; the locale is the language picked in Settings, at first the browser's (its country included).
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

const NB = "\u202f";
const isFr = (loc) => loc.startsWith("fr");
const asDate = (when) => (when instanceof Date ? when : new Date(when));

/** The French way, on 24 hours: "23 h 30", "9 h 05", and "23 h" on the hour (narrow spaces, never split). */
function frTime(d) {
  const h = d.getHours(), m = d.getMinutes();
  return m ? `${h}${NB}h${NB}${String(m).padStart(2, "0")}` : `${h}${NB}h`;
}

/** "9:05 PM" on 12 hours, but "09:05" and "00:00" on 24 (Intl's numeric hour would write "0:00"). */
const twelve = (loc) => /h1[12]/.test(new Intl.DateTimeFormat(loc, { hour: "numeric" }).resolvedOptions().hourCycle ?? "");
const hourStyle = (loc) => (twelve(loc) ? "numeric" : "2-digit");

/** A time of day (ISO string, Date or ms): "23 h 30", "11:30 PM", "23:30", "오후 11:30"… */
export function fmtTime(when, lang = "fr") {
  const d = asDate(when), loc = locale(lang);
  return isFr(loc) ? frTime(d) : new Intl.DateTimeFormat(loc, { hour: hourStyle(loc), minute: "2-digit" }).format(d);
}

/** An hour on its own (0-23): "23 h", "11 PM", "23 Uhr", "23時"; "23:00" where the locale would say a bare "23". */
export function fmtHour(hour, lang = "fr") {
  const h = Number(hour), loc = locale(lang);
  if (isFr(loc)) return `${h}${NB}h`;
  const s = new Intl.DateTimeFormat(loc, { hour: "numeric" }).format(new Date(2024, 0, 1, h));
  return /^\d+$/.test(s) ? `${String(h).padStart(2, "0")}:00` : s;
}

/** A day and its time: "ven. 18 déc., 23 h 30", "Fri, Dec 18, 11:30 PM". */
export function fmtDateTime(when, lang = "fr") {
  const d = asDate(when), loc = locale(lang);
  if (isFr(loc)) return `${new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short" }).format(d)}, ${frTime(d)}`;
  return new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short", hour: hourStyle(loc), minute: "2-digit" }).format(d);
}

/** A short date and its time: "18/12/2026 23 h 30", "12/18/26, 11:30 PM". */
export function fmtDateTimeShort(when, lang = "fr") {
  const d = asDate(when), loc = locale(lang);
  if (isFr(loc)) return `${new Intl.DateTimeFormat(loc, { dateStyle: "short" }).format(d)} ${frTime(d)}`;
  return new Intl.DateTimeFormat(loc, { dateStyle: "short", timeStyle: "short" }).format(d);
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

/** What programs add at the end of a video's name: its size, its rate, how it is packed. */
const PACKED = /[\s([]*\b(?:\d{3,4}p(?:\d{2,3})?|\d{2,3}\s?fps|[hx]\.?26[45]|hevc|av1|vp9|aac)\b[)\]\s]*$/i;
/** The name of a video file as somebody would write it (1.9.7): no extension, spaces for underscores, nothing technical at the end. @param {string} file */
export function videoTitle(file) {
  const whole = file.replace(/\.[^.\s]{1,5}$/, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  let name = whole;
  while (PACKED.test(name)) name = name.replace(PACKED, "").trim();
  return name.replace(/[\s–-]+$/, "").trim() || whole;
}
