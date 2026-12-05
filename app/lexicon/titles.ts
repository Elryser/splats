// Splashtag titles ("Jeune de la Contrée Clabousse") in every game language. SplatNet sends a title as one
// string in the language the match was fetched in, without ids. The game builds it from an adjective and a
// subject (CommonMsg/Byname/BynameAdjective and BynameSubject in the game text): this finds the two parts
// in the source language, then builds the same title in the target language, with the subject's gender
// choosing the adjective's ending (French, Spanish, Italian, German, Dutch, Russian).
import type { AppLang } from "../lang.ts";

type Text = Record<string, Record<string, string>>;
export type TitleTable = { adj: Record<string, string>; subj: Record<string, string> };

/** The two title sections of one language file of the game text. */
export function titleTable(text: Text): TitleTable {
  return { adj: { ...(text["CommonMsg/Byname/BynameAdjective"] ?? {}) }, subj: { ...(text["CommonMsg/Byname/BynameSubject"] ?? {}) } };
}

/** Subject first in the Romance languages ("Jeune pataud"), adjective first elsewhere ("Fresh Squid"). */
const SUBJECT_FIRST = new Set(["fr", "es", "it"]);
/** No space between the parts in Japanese and Chinese. */
const NO_SPACE = new Set(["ja", "zh"]);
const base = (l: AppLang) => l.split("-")[0];

const GENDER_TAG = /\[group=00c9 type=0000 params=([0-9a-f]{2})[^\]]*\]/;
const ENDING_TAG = /\[group=00c9 type=0005 params=([0-9a-f ]*)\]/;
const JOIN_TAG = /\[group=00c9 type=0009 params=[^\]]*\]/;

function plain(s: string): string {
  return s.replace(/\[ruby="[^"]*"\]([^[]*)\[\/ruby\]/g, "$1").replace(/\[[^\]]*\]/g, "");
}

/** The endings packed in an adjective tag: UTF-16LE strings, each after its byte length, one per gender. */
export function endings(params: string): string[] {
  const b = params.trim().split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16));
  const out: string[] = [];
  let i = 0;
  while (i + 1 < b.length) {
    const len = b[i] | (b[i + 1] << 8);
    i += 2;
    if (i + len > b.length) break;
    let s = "";
    for (let j = 0; j + 1 < len; j += 2) s += String.fromCharCode(b[i + j] | (b[i + j + 1] << 8));
    out.push(s);
    i += len;
  }
  return out;
}

type Subject = { key: string; text: string; gender: number };
type AdjForm = { id: string; text: string; gender: number | null; join: boolean };

function subject(key: string, raw: string): Subject | null {
  const text = plain(raw).trim();
  if (!text) return null;
  const g = GENDER_TAG.exec(raw);
  return { key, text, gender: g ? parseInt(g[1], 16) : 0 };
}

/** Every written form of an adjective: one per gender when it has endings, else a single form. */
function adjForms(id: string, raw: string): AdjForm[] {
  const join = JOIN_TAG.test(raw);
  const m = ENDING_TAG.exec(raw);
  if (!m) return [{ id, text: plain(raw).trim(), gender: null, join }];
  const ends = endings(m[1]);
  return ends.map((e, i) => ({ id, text: plain(raw.replace(ENDING_TAG, e)).trim(), gender: i + 1, join }));
}

function adjFor(raw: string, gender: number): { text: string; join: boolean } {
  const forms = adjForms("", raw);
  const f = forms.find((x) => x.gender === gender) ?? forms.find((x) => x.gender === null) ?? forms[0];
  return { text: f?.text ?? "", join: f?.join ?? false };
}

type Book = { lang: AppLang; table: TitleTable; adj: Map<string, AdjForm[]>; subj: Map<string, Subject[]> };
const books = new Map<string, Book>();

function book(lang: AppLang, table: TitleTable): Book {
  const sig = `${lang}|${Object.keys(table.adj).length}|${Object.keys(table.subj).length}`;
  const hit = books.get(sig);
  if (hit && hit.table === table) return hit;
  const adj = new Map<string, AdjForm[]>();
  for (const [id, raw] of Object.entries(table.adj)) {
    for (const f of adjForms(id, raw)) if (f.text) adj.set(f.text, [...(adj.get(f.text) ?? []), f]);
  }
  const subj = new Map<string, Subject[]>();
  for (const [key, raw] of Object.entries(table.subj)) {
    const s = subject(key, raw);
    if (s) subj.set(s.text, [...(subj.get(s.text) ?? []), s]);
  }
  const b = { lang, table, adj, subj };
  books.set(sig, b);
  return b;
}

export type TitleParts = { adj: string; subj: string };

/** Finds the adjective id and subject key a title was built from, or null. */
export function decompose(title: string, lang: AppLang, table: TitleTable): TitleParts | null {
  const b = book(lang, table);
  const t = title.trim();
  const subjectFirst = SUBJECT_FIRST.has(base(lang));
  for (let i = 1; i < t.length; i++) {
    const left = t.slice(0, i).trimEnd(), right = t.slice(i).trimStart();
    if (!left || !right) continue;
    const [aText, sText] = subjectFirst ? [right, left] : [left, right];
    const subs = b.subj.get(sText) ?? b.subj.get(sText.charAt(0).toLowerCase() + sText.slice(1));
    const adjs = b.adj.get(aText) ?? b.adj.get(aText.charAt(0).toLowerCase() + aText.slice(1));
    if (!subs || !adjs) continue;
    for (const s of subs) {
      const a = adjs.find((x) => x.gender === null || x.gender === s.gender) ?? null;
      if (a) return { adj: a.id, subj: s.key };
    }
    return { adj: adjs[0].id, subj: subs[0].key };
  }
  return null;
}

/** Builds a title from its parts in one language. */
export function compose(parts: TitleParts, lang: AppLang, table: TitleTable): string | null {
  const variant = (k: string) => {
    const s = table.subj[k];
    return s && plain(s).trim() ? s : null;
  };
  const rawSubj = variant(parts.subj) ?? variant(parts.subj.replace(/_\d+$/, "_0"));
  const rawAdj = table.adj[parts.adj];
  if (!rawSubj || rawAdj === undefined) return null;
  const s = subject(parts.subj, rawSubj)!;
  const a = adjFor(rawAdj, s.gender);
  const gap = a.join || NO_SPACE.has(base(lang)) ? "" : " ";
  const out = SUBJECT_FIRST.has(base(lang)) ? `${s.text}${gap}${a.text}` : `${a.text}${gap}${s.text}`;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * The title in the target language. Tries the source language first when known, then every other table.
 * Returns the title unchanged when it cannot be read (a table missing, a title from a newer game version).
 */
export function translateTitle(
  title: string | null | undefined,
  to: AppLang,
  tables: Map<AppLang, TitleTable>,
  from?: AppLang | null,
): string | null {
  if (!title) return title ?? null;
  const target = tables.get(to);
  if (!target || from === to) return title;
  // Source language first when known; otherwise the target first, so a title already in it stays as sent.
  const first = from && tables.has(from) ? from : to;
  const order = [first, ...[...tables.keys()].filter((l) => l !== first)];
  for (const l of order) {
    const parts = decompose(title, l, tables.get(l)!);
    if (parts) return l === to ? title : compose(parts, to, target) ?? title;
  }
  return title;
}
