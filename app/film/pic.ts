// A name as the game writes it (1.9.6), a small picture of its letters: what a page may send of it, and nothing else.
import { ROWS, WIDEST } from "../ui/js/vision/names.js";

export type Pic = { w: number; px: string };
export function cleanPic(raw: unknown): Pic | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || !Number.isInteger(r.w) || (r.w as number) < 2 || (r.w as number) > WIDEST || typeof r.px !== "string") return null;
  return r.px.length === 4 * Math.ceil(Math.ceil(((r.w as number) * ROWS) / 4) / 3) && /^[A-Za-z0-9+/]+={0,2}$/.test(r.px) ? { w: r.w as number, px: r.px } : null;
}
/** One for each of the eight. */
export const cleanTags = (raw: unknown): (Pic | null)[] => Array.from({ length: 8 }, (_, k) => cleanPic((raw as unknown[] | null)?.[k]));
