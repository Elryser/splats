// What a patch changes (1.9.4), read on Nintendo's own update page: versions, days and tables, never a sentence made up. When the page
// is not laid out as expected, nothing is read, and SPLATS stays silent.

/** `points`: the special's points before and after. */
export type Change = { names: string[]; lines: string[]; points?: [number, number] };
export type Notes = { version: string; date: string; changes: Change[] };

export const NOTES_URL = "https://en-americas-support.nintendo.com/app/answers/detail/a_id/59461";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", reg: "", trade: "" };

const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
  const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
});
/** The lines of a piece of the page: one per paragraph, item or line break. */
const linesOf = (html: string) => decode(html.replace(/<(br|\/p|\/li|\/div)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "")).replace(/[‘’]/g, "'").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);

function changesOf(html: string): Change[] {
  const out: Change[] = [];
  for (const [, table] of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => linesOf(c[1])));
    const head = (rows.shift() ?? []).map((c) => c.join(" ").toLowerCase());
    if (!head[0]?.includes("weapon")) continue;
    const points = head.length === 3 && head[1].includes("before") && head[2].includes("after");
    if (!points && head.length !== 2) continue;
    for (const c of rows) {
      if (c.length !== head.length || !c[0].length) continue;
      if (!points) c[1].length && out.push({ names: c[0], lines: c[1] });
      else {
        const [a, b] = [c[1], c[2]].map((x) => Number(/^\d+/.exec(x.join(" "))?.[0]));
        if (a > 0 && b > 0) out.push({ names: c[0], lines: [], points: [a, b] });
      }
    }
  }
  return out;
}

/** The versions of the page, in its order; one told twice (a list of links, then the text) counts once. */
export function parseNotes(html: string): Notes[] {
  const page = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/gi, "").replace(/&nbsp;|&#160;|\u00a0/gi, " ");
  const marks = [...page.matchAll(/Ver\.\s*(\d{1,2}\.\d{1,2}\.\d{1,2})\s*\(\s*Released\s+([a-z]+)\s+(\d{1,2}),\s*(\d{4})\s*\)/gi)], out = new Map<string, Notes>();
  marks.forEach((m, i) => {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1, date = `${m[4]}-${String(month).padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    if (!month || Number.isNaN(Date.parse(date))) return;
    const n = out.get(m[1]) ?? { version: m[1], date, changes: [] };
    n.changes.push(...changesOf(page.slice(m.index! + m[0].length, marks[i + 1]?.index)));
    out.set(m[1], n);
  });
  return [...out.values()];
}

export type What = "damage" | "ink" | "paint" | "range" | "rate" | "time" | "speed" | "hp" | "duration" | "points" | "other";
export type Line = { what: What; up: boolean | null; good: boolean | null; value?: { from: number; to: number } | { pct: number }; text: string };

/** Which way more of it goes for the one who holds the weapon. In this order: "ink consumption" is not ground inked. */
const SUBJECTS: [What, RegExp, boolean][] = [
  ["ink", /ink (consumption|consumed|used|usage|required)|(amount|consumption) of ink (consumed|used|required)/, false],
  ["time", /\b(time|delay|frames|wait)\b.*\b(before|between|until|takes|required|needed|after|begins?)\b/, false],
  ["duration", /\b(duration|lasts|length of time)\b/, true],
  ["paint", /\b(inked|ink coverage|painted|inking)\b/, true],
  ["damage", /\bdamage\b/, true],
  ["rate", /\b(firing rate|rate of fire|firing speed)\b/, true],
  ["range", /\b(range|distance|reach)\b/, true],
  ["speed", /\b(speed|mobility)\b/, true],
  ["hp", /\b(durability|hp|health)\b/, true],
];
/** Words that turn the meaning round, or make it depend: then it is a change, and nothing more. */
const UNSURE = /\b(taken|received|sustained|opponents?'?|enem(y|ies)|allies|teammates|canopy|vulnerab\w*|unable|splatted|hitbox|hurtbox|tower|rainmaker|spread|deviat\w*|if|when not|except|instead|only)\b/;

export function readLine(text: string): Line {
  const s = text.toLowerCase(), up = /\b(increased|extended|raised|lengthened|widened|expanded|improved|boosted)\b/.test(s), down = /\b(decreased|reduced|lowered|shortened|narrowed|weakened)\b/.test(s);
  const from = /\bfrom (\d+(?:\.\d+)?)%? to (\d+(?:\.\d+)?)/.exec(s), pct = /(\d+(?:\.\d+)?) ?%/.exec(s);
  const value = from ? { value: { from: Number(from[1]), to: Number(from[2]) } } : pct ? { value: { pct: Number(pct[1]) } } : {};
  const subject = SUBJECTS.find(([, re]) => re.test(s));
  if (up === down || !subject || UNSURE.test(s)) return { what: "other", up: null, good: null, ...value, text };
  return { what: subject[0], up, good: subject[2] === up, ...value, text };
}

/** Fewer points: the special comes back sooner. */
export const pointsLine = ([from, to]: [number, number]): Line => ({ what: "points", up: to > from, good: to < from, value: { from, to }, text: "" });
