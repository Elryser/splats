// Pure formatting helpers (no DOM). French uses U+202F before % and a real minus sign U+2212.
const locale = (lang) => (lang === "en" ? "en-US" : "fr-FR");

export function fmtNum(v, digits = 0, lang = "fr") {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(v)
    .replace(/ /g, " ");
}

export function fmtPct(rate, lang = "fr") {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return "—";
  const n = Math.round(rate * 100);
  return lang === "en" ? `${n}%` : `${n} %`;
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
