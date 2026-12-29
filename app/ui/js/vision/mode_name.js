// The name of the mode, written in large white letters in the middle of the picture while the banners are there (1.9.8): the mode is known a quarter of a minute before the clock
// starts, in any language of the game. Nobody reads the letters: what they look like is learned once, from a match whose counters said which mode it was (app/film/modes.ts).

/** The part that always has the black splash behind it, in a 1280 x 720 picture; the size of a cell in it. */
export const MODE = { x: 500, y: 246, w: 280, h: 152 };
const CELL = 4, COLS = MODE.w / CELL, ROWS = MODE.h / CELL;
export const MODE_CELLS = COLS * ROWS;
/** White letters and the black behind them; how much of the part each of them fills; from there on it is the same name, two cells aside at most. */
const WHITE = 175, DARK = 60, LETTERS = [0.1, 0.5], GROUND = 0.4, ASIDE = 2;
export const SAME_MODE = 0.8;

/** What is written there, 0 to 3 for each cell, in base64; null when it is not a name on its splash. @param {ArrayLike<number> | null | undefined} px RGBA @returns {string | null} */
export function modeLook(px) {
  if (!px) return null;
  const cells = new Uint8Array(MODE_CELLS);
  let white = 0, dark = 0;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    let n = 0;
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const p = ((y * CELL + j) * MODE.w + x * CELL + i) * 4;
      if (Math.min(px[p], px[p + 1], px[p + 2]) > WHITE) n++;
      else if (Math.max(px[p], px[p + 1], px[p + 2]) < DARK) dark++;
    }
    white += n;
    cells[y * COLS + x] = Math.round((n / (CELL * CELL)) * 3);
  }
  const all = MODE.w * MODE.h;
  if (white < all * LETTERS[0] || white > all * LETTERS[1] || dark < all * GROUND) return null;
  const bytes = new Uint8Array(Math.ceil(MODE_CELLS / 4));
  cells.forEach((v, q) => (bytes[q >> 2] |= v << ((q & 3) * 2)));
  return btoa(String.fromCharCode(...bytes));
}
const cellsOf = (/** @type {string} */ s) => {
  const b = atob(s), out = new Uint8Array(MODE_CELLS);
  for (let q = 0; q < MODE_CELLS; q++) out[q] = (b.charCodeAt(q >> 2) >> ((q & 3) * 2)) & 3;
  return out;
};
/** How much two of these look the same, 0 to 1. @param {string} a @param {string} b */
export function sameMode(a, b) {
  const p = cellsOf(a), q = cellsOf(b);
  let best = 0;
  for (let dy = -ASIDE; dy <= ASIDE; dy++) for (let dx = -ASIDE; dx <= ASIDE; dx++) {
    let n = 0, sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0;
    for (let y = Math.max(0, dy); y < Math.min(ROWS, ROWS + dy); y++) for (let x = Math.max(0, dx); x < Math.min(COLS, COLS + dx); x++) {
      const u = p[y * COLS + x], v = q[(y - dy) * COLS + x - dx];
      n++;
      sp += u;
      sq += v;
      spp += u * u;
      sqq += v * v;
      spq += u * v;
    }
    const c = (spq - (sp * sq) / n) / Math.sqrt((spp - (sp * sp) / n) * (sqq - (sq * sq) / n) || 1);
    if (c > best) best = c;
  }
  return best;
}
