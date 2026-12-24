// What Discord makes of a text (1.9.3): bold, italic, struck out, times, people, roles, channels. Pure: a tree of plain pieces,
// which the page turns into elements. Never markup taken as it is.
const STYLES = [["**", "b"], ["__", "u"], ["~~", "s"], ["*", "i"], ["_", "i"], ["`", "code"]];
const TAG = /^<(?:t:(-?\d+)(?::([tTdDfFR]))?|@!?(\d+)|@&(\d+)|#(\d+)|a?:(\w+):(\d+))>/, LINK = /^\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/;

/** Pieces: a string, or { k: "b" | "i" | "u" | "s" | "code" | "time" | "user" | "role" | "channel" | "emoji" | "link", ... }. */
export function parse(text) {
  const out = [];
  let plain = "", i = 0;
  const flush = () => {
    if (plain) out.push(plain);
    plain = "";
  };
  while (i < text.length) {
    const rest = text.slice(i);
    // A sign with a stroke before it is only a sign.
    if (rest[0] === "\\" && rest.length > 1 && /[^\p{L}\p{N}\s]/u.test(rest[1])) {
      plain += rest[1];
      i += 2;
      continue;
    }
    const tag = rest[0] === "<" ? TAG.exec(rest) : null;
    if (tag) {
      flush();
      const [all, at, how, user, role, channel, emoji] = tag;
      out.push(at ? { k: "time", at: Number(at) * 1000, how: how ?? "f" } : user ? { k: "user", id: user } : role ? { k: "role", id: role } : channel ? { k: "channel", id: channel } : { k: "emoji", name: emoji });
      i += all.length;
      continue;
    }
    const link = rest[0] === "[" ? LINK.exec(rest) : null;
    if (link) {
      flush();
      out.push({ k: "link", in: parse(link[1]) });
      i += link[0].length;
      continue;
    }
    const style = STYLES.find(([m]) => rest.startsWith(m)), end = style ? closing(rest, style[0]) : -1;
    // "snake_case" is a word, not italic.
    if (style && end > 0 && !(style[0] === "_" && (/[\p{L}\p{N}]/u.test(text[i - 1] ?? "") || /[\p{L}\p{N}]/u.test(rest[end + 1] ?? "")))) {
      flush();
      const inside = rest.slice(style[0].length, end);
      out.push({ k: style[1], in: style[1] === "code" ? [inside] : parse(inside) });
      i += end + style[0].length;
      continue;
    }
    plain += rest[0];
    i++;
  }
  flush();
  return out;
}
/** Where the same mark comes back, with something before it. */
function closing(s, mark) {
  for (let i = mark.length; i <= s.length - mark.length; i++) {
    if (s[i] === "\\") i++;
    else if (s.startsWith(mark, i) && i > mark.length && !(mark.length === 1 && s[i + 1] === mark)) return i;
    else if (mark.length === 1 && s.startsWith(mark + mark, i)) i++;
  }
  return -1;
}

/** A time as Discord writes it, in the reader's own hour. */
export function timeText(at, how, lang, now = Date.now()) {
  const d = new Date(at), f = (o) => new Intl.DateTimeFormat(lang, o).format(d);
  if (how === "R") {
    const s = Math.round((at - now) / 1000), a = Math.abs(s), [n, u] = a < 60 ? [s, "second"] : a < 3600 ? [s / 60, "minute"] : a < 86_400 ? [s / 3600, "hour"] : a < 2_592_000 ? [s / 86_400, "day"] : [s / 2_592_000, "month"];
    return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(Math.round(n), u);
  }
  if (how === "t") return f({ hour: "numeric", minute: "2-digit" });
  if (how === "T") return f({ hour: "numeric", minute: "2-digit", second: "2-digit" });
  if (how === "d") return f({ dateStyle: "short" });
  if (how === "D") return f({ dateStyle: "long" });
  if (how === "F") return f({ dateStyle: "full", timeStyle: "short" });
  return f({ dateStyle: "long", timeStyle: "short" });
}

const LINES = /^(#{1,3}|-#|>|[-*])\s+(.*)$/;
/** Line by line: titles, quotes, lists. */
export const lines = (text) => text.split("\n").map((l) => {
  const m = LINES.exec(l);
  return m ? { as: m[1][0] === "#" ? `h${m[1].length}` : m[1] === ">" ? "quote" : m[1] === "-#" ? "small" : "item", in: parse(m[2]) } : { as: "line", in: parse(l) };
});
/** "2026-12-26T21:00" for the date and time fields, on this PC's clock. */
export const toField = (iso) => {
  const d = new Date(iso), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** What one writes: "@Équipe", "#general"; what Discord wants: their numbers. The longest names first, "Équipe A" before "Équipe". */
const sorted = (l) => [...l].filter((x) => x.name).sort((a, b) => b.name.length - a.name.length);
export const toWords = (text, { roles, channels }) => text.replace(/<@&(\d+)>/g, (all, id) => (roles.find((r) => r.id === id) ? `@${roles.find((r) => r.id === id).name}` : all)).replace(/<#(\d+)>/g, (all, id) => (channels.find((c) => c.id === id) ? `#${channels.find((c) => c.id === id).name}` : all));
export function toNumbers(text, { roles, channels }) {
  let out = "", i = 0;
  const r = sorted(roles), c = sorted(channels), ends = (s) => !/^[\p{L}\p{N}_]/u.test(s);
  while (i < text.length) {
    const rest = text.slice(i), list = rest[0] === "@" ? r : rest[0] === "#" ? c : null, x = list?.find((y) => rest.startsWith(y.name, 1) && ends(rest.slice(1 + y.name.length)));
    out += x ? (rest[0] === "@" ? `<@&${x.id}>` : `<#${x.id}>`) : rest[0];
    i += x ? x.name.length + 1 : 1;
  }
  return out;
}
