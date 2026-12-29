// The player's own pictures on the screen given to OBS (1.9.7). Each part of that screen has a template: a drawing at the right size, opened in any
// drawing program, with a named place for each live text. The places move, change size, colour and font like the rest of the drawing, or go away; SPLATS
// reads them back and writes in them what happens in the set. What is in the layers "color-a" and "color-b" takes the colours of the two teams.
// Pure: skin_import.js reads the files in the page, app/studio/skins.ts keeps them, onair_skin.js puts them on air.

/** What each named place shows. "block": a whole piece of SPLATS (the maps, a table), at the width of its place. */
export const ZONES = /** @type {Record<string, "text" | "lines" | "logo" | "wins" | "photo" | "clock" | "block">} */ ({
  "logo-a": "logo", "logo-b": "logo", "logo-winner": "logo", "name-a": "text", "name-b": "text", "score-a": "text", "score-b": "text", "wins-a": "wins", "wins-b": "wins",
  map: "text", mode: "text", stage: "text", where: "text", event: "text", round: "text", bo: "text", photo: "photo", value: "text", text: "lines", message: "lines", detail: "text", clock: "clock",
  "caster-1": "text", "caster-2": "text", "caster-3": "text", "caster-4": "text", "role-1": "text", "role-2": "text", "role-3": "text", "role-4": "text",
  maps: "block", "players-a": "block", "players-b": "block", leaders: "block", next: "block",
  name: "text", session: "text", xp: "text", delta: "text", goal: "text", last: "text",
});
/** Colours that change with the set: the two teams, the one who won, the accent of SPLATS. */
export const INKS = ["a", "b", "winner", "accent"];
/** The layers of a drawing, from the back to the front. */
export const LAYERS = ["under", ...INKS, "over"];
export const INK_HEX = { a: "#4F7BFF", b: "#FFC23D", winner: "#4F7BFF", accent: "#D6F53D" };

const W = 1920, H = 1080, PANE = "#0C0C0F", SOFT = "#C9C9D1";
const box = (x, y, w, h) => ({ x, y, w, h });
const text = (x, y, w, h, size, o = {}) => ({ x, y, w, h, size, align: "l", color: "#FFFFFF", weight: 900, font: "", ...o });
const mid = (x, y, w, h, size, o = {}) => text(x, y, w, h, size, { align: "c", ...o });
const right = (x, y, w, h, size, o = {}) => text(x, y, w, h, size, { align: "r", ...o });
const rect = (x, y, w, h, r, fill, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${more}/>`;
/** A box with only some of its corners rounded: top left, top right, bottom right, bottom left. */
const corners = (x, y, w, h, [a, b, c, d], fill, more = "") => `<path d="M${x + a} ${y}H${x + w - b}Q${x + w} ${y} ${x + w} ${y + b}V${y + h - c}Q${x + w} ${y + h} ${x + w - c} ${y + h}H${x + d}Q${x} ${y + h} ${x} ${y + h - d}V${y + a}Q${x} ${y} ${x + a} ${y}Z" fill="${fill}"${more}/>`;
/** The same places, elsewhere on a larger drawing. */
const at = (dx, dy, zones) => Object.fromEntries(Object.entries(zones).map(([k, z]) => [k, { ...z, x: z.x + dx, y: z.y + dy }]));
const moved = (dx, dy, svg) => `<g transform="translate(${dx} ${dy})">${svg}</g>`;

// ---------------------------------------------------------------- the drawings SPLATS starts from
const score = {
  under: rect(0, 0, 560, 192, 20, PANE, ' fill-opacity="0.94"') + rect(68, 68, 492, 2, 0, "#FFFFFF", ' fill-opacity="0.08"') + corners(0, 138, 560, 54, [0, 0, 20, 20], "#24242A"),
  a: corners(0, 0, 68, 68, [20, 0, 0, 0], INK_HEX.a), b: rect(0, 70, 68, 68, 0, INK_HEX.b),
  zones: {
    "logo-a": box(0, 0, 68, 68), "name-a": text(86, 0, 262, 68, 28), "wins-a": box(362, 27, 104, 14), "score-a": mid(480, 0, 62, 68, 44),
    "logo-b": box(0, 70, 68, 68), "name-b": text(86, 70, 262, 68, 28), "wins-b": box(362, 97, 104, 14), "score-b": mid(480, 70, 62, 68, 44),
    map: text(22, 138, 88, 54, 19), where: text(116, 138, 422, 54, 19, { weight: 800 }),
  },
};
const casters = {
  under: rect(0, 0, 520, 88, 18, PANE, ' fill-opacity="0.94"') + rect(259, 0, 2, 88, 0, "#FFFFFF", ' fill-opacity="0.1"'), accent: corners(0, 0, 8, 88, [8, 0, 0, 8], INK_HEX.accent),
  zones: {
    "caster-1": text(28, 12, 218, 36, 25), "role-1": text(28, 46, 218, 28, 17, { weight: 700, color: SOFT }),
    "caster-2": text(284, 12, 218, 36, 25), "role-2": text(284, 46, 218, 28, 17, { weight: 700, color: SOFT }),
  },
};
const glows = {
  under: rect(0, 0, W, H, 0, "#0B0B0D"),
  a: `<defs><radialGradient id="ga" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1200"><stop offset="0" stop-color="${INK_HEX.a}" stop-opacity="0.36"/><stop offset="0.72" stop-color="${INK_HEX.a}" stop-opacity="0"/></radialGradient></defs>${rect(0, 0, W, H, 0, "url(#ga)")}`,
  b: `<defs><radialGradient id="gb" gradientUnits="userSpaceOnUse" cx="${W}" cy="${H}" r="1200"><stop offset="0" stop-color="${INK_HEX.b}" stop-opacity="0.32"/><stop offset="0.72" stop-color="${INK_HEX.b}" stop-opacity="0"/></radialGradient></defs>${rect(0, 0, W, H, 0, "url(#gb)")}`,
};
const event = { event: mid(360, 84, 1200, 46, 30), round: mid(660, 134, 600, 34, 22, { weight: 800 }) };
/** The band of the two teams, from edge to edge, the seam leaning. */
const band = (y, h) => ({
  a: `<path d="M0 ${y}H1009L911 ${y + h}H0Z" fill="${INK_HEX.a}"/>`, b: `<path d="M1009 ${y}H1920V${y + h}H911Z" fill="${INK_HEX.b}"/>`,
  over: `<circle cx="960" cy="${y + h / 2}" r="66" fill="#0D0D0F"/><text x="960" y="${y + h / 2 + 16}" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-weight="900" font-size="46" fill="#FFFFFF">VS</text>`,
  zones: { "logo-a": box(330, y + 34, 190, 190), "name-a": mid(80, y + 236, 700, 100, 70), "logo-b": box(1400, y + 34, 190, 190), "name-b": mid(1140, y + 236, 700, 100, 70) },
});
const vs = band(210, 370), MAPS = box(72, 800, 1776, 224);

/** Where the game writes at the top in play: its players, its clock, its counters, the gauge of the special. */
const HUD = [{ ...box(430, 0, 1060, 262), is: "hud" }, { ...box(1600, 0, 320, 216), is: "gauge" }];

/**
 * The parts of the screen, in the order of the page. `view`: the screen of the look tab that shows it; `k`: how many dots are kept for one of the screen;
 * `whole`: without a named place in the file, SPLATS lays the screen out itself over the picture.
 * @type {Record<string, { w: number, h: number, kind: "set" | "solo" | "both", view: string, k: number, whole?: boolean, under?: string, a?: string, b?: string, winner?: string, accent?: string, over?: string, zones: Record<string, any>, free?: any[] }>}
 */
export const PARTS = {
  score: { w: 560, h: 192, kind: "set", view: "live", k: 2, ...score },
  casters: { w: 520, h: 88, kind: "set", view: "live", k: 2, ...casters },
  live: {
    w: W, h: H, kind: "set", view: "live", k: 1, free: HUD,
    under: moved(36, 36, score.under) + moved(36, 956, casters.under) + rect(1464, 956, 420, 88, 18, PANE, ' fill-opacity="0.94"'), a: moved(36, 36, score.a), b: moved(36, 36, score.b), accent: moved(36, 956, casters.accent),
    zones: { ...at(36, 36, score.zones), ...at(36, 956, casters.zones), event: right(1488, 966, 372, 38, 25), round: right(1488, 1000, 372, 32, 18, { weight: 700, color: SOFT }) },
  },
  card: {
    w: 940, h: 132, kind: "both", view: "say", k: 2, under: rect(0, 0, 940, 132, 24, PANE, ' fill-opacity="0.94"'), accent: corners(0, 0, 230, 132, [24, 0, 0, 24], INK_HEX.accent),
    zones: { value: mid(14, 0, 202, 132, 72, { color: "#0D0D0F" }), text: text(262, 12, 646, 108, 30, { weight: 800 }) },
  },
  intro: {
    w: 1180, h: 300, kind: "set", view: "intro", k: 1.5,
    under: `<defs><linearGradient id="fade"><stop offset="0.22" stop-color="#08080A" stop-opacity="0.95"/><stop offset="0.55" stop-color="#08080A" stop-opacity="0.62"/><stop offset="1" stop-color="#08080A" stop-opacity="0.12"/></linearGradient></defs>${rect(0, 0, 1180, 300, 30, "url(#fade)")}${rect(940, 214, 212, 60, 16, PANE)}`,
    accent: rect(54, 50, 128, 46, 23, INK_HEX.accent), a: rect(960, 227, 18, 34, 5, INK_HEX.a), b: rect(1114, 227, 18, 34, 5, INK_HEX.b), over: rect(1038, 241, 16, 5, 2, "#7A7A86"),
    zones: { photo: { ...box(0, 0, 1180, 300), round: 30 }, map: mid(54, 50, 128, 46, 23, { color: "#0D0D0F" }), mode: text(54, 104, 820, 84, 70), stage: text(54, 194, 820, 48, 34, { weight: 800 }), "score-a": mid(984, 214, 50, 60, 34), "score-b": mid(1058, 214, 50, 60, 34) },
  },
  all: { w: W, h: H, kind: "both", view: "pause", k: 1, whole: true, ...glows, zones: {} },
  start: {
    w: W, h: H, kind: "set", view: "start", k: 1, whole: true, under: glows.under, a: glows.a + vs.a, b: glows.b + vs.b, over: vs.over,
    zones: { ...event, ...vs.zones, message: mid(260, 592, 1400, 44, 30, { weight: 700 }), clock: mid(360, 640, 1200, 134, 128, { color: INK_HEX.accent }), maps: MAPS },
  },
  teams: { w: W, h: H, kind: "set", view: "teams", k: 1, whole: true, ...glows, zones: { ...event, "players-a": box(72, 190, 874, 570), "players-b": box(974, 190, 874, 570), maps: MAPS } },
  between: {
    w: W, h: H, kind: "set", view: "between", k: 1, whole: true, ...glows,
    zones: { event: text(72, 44, 900, 44, 30), message: text(72, 92, 1180, 92, 76), detail: text(72, 190, 1180, 40, 30, { weight: 700 }), clock: right(1290, 60, 558, 120, 96, { color: INK_HEX.accent }), "players-a": box(72, 260, 874, 440), "players-b": box(974, 260, 874, 440), maps: MAPS },
  },
  pause: { w: W, h: H, kind: "both", view: "pause", k: 1, whole: true, ...glows, zones: { ...event, message: mid(160, 270, 1600, 140, 118), detail: mid(260, 430, 1400, 46, 30, { weight: 700 }), clock: mid(360, 520, 1200, 140, 128, { color: INK_HEX.accent }), maps: MAPS } },
  end: {
    w: W, h: H, kind: "both", view: "end", k: 1, whole: true, ...glows, winner: `<path d="M0 200H1920V540L0 586Z" fill="${INK_HEX.winner}"/>`,
    zones: { ...event, "logo-winner": box(870, 216, 180, 180), message: mid(160, 400, 1600, 120, 100), leaders: box(260, 626, 1400, 130), maps: MAPS },
  },
  hide: { w: W, h: H, kind: "both", view: "hide", k: 1, whole: true, ...glows, zones: { ...event, message: mid(160, 210, 1600, 110, 80), next: box(370, 380, 1180, 460) } },
  solo: {
    w: W, h: H, kind: "solo", view: "live", k: 1, free: HUD, under: rect(36, 940, 940, 104, 22, PANE, ' fill-opacity="0.94"') + [276, 636].map((x) => rect(x, 940, 2, 104, 0, "#FFFFFF", ' fill-opacity="0.1"')).join(""),
    zones: {
      name: text(64, 954, 200, 30, 17, { weight: 700, color: SOFT }), session: text(64, 984, 200, 46, 42), xp: text(304, 954, 320, 46, 42), delta: text(304, 1002, 320, 26, 18, { weight: 800, color: INK_HEX.accent }),
      last: text(664, 954, 290, 46, 33), goal: text(664, 1002, 290, 26, 18, { weight: 800, color: SOFT }),
    },
  },
};
/** The parts of a show, each before the general one that stands for it. @param {"set" | "solo"} kind */
export const partsOf = (kind) => Object.keys(PARTS).filter((k) => PARTS[k].kind === kind || PARTS[k].kind === "both");
/** The part that draws a full screen: its own, else the one of all of them; null when it is SPLATS's. @param {Record<string, any> | null | undefined} parts @param {string} scene @param {"set" | "solo"} [kind] @returns {string | null} */
export const screenOf = (parts, scene, kind = "set") => (parts?.[scene] && partsOf(kind).includes(scene) ? scene : parts?.all && PARTS[scene]?.whole ? "all" : null);

// ---------------------------------------------------------------- the template
const esc = (s) => String(s ?? "").replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
const HINT = "#00D8FF";
/** One place: a box, and a text that shows its size, its colour and its side; what the others are is written in them. */
function place(id, z, words) {
  const kind = ZONES[id], size = z.size ?? Math.min(26, z.h * 0.5), x = z.align === "c" ? z.x + z.w / 2 : z.align === "r" ? z.x + z.w : z.x, anchor = z.align === "c" ? "middle" : z.align === "r" ? "end" : "start";
  const label = Math.round(Math.min(26, Math.max(11, z.h * 0.26))), shown = kind === "text" || kind === "lines" || kind === "clock", said = words.sample?.[id] ?? (shown ? words.zones?.[id] ?? id : "");
  return `<g id="${id}"><rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}"${z.round ? ` rx="${z.round}"` : ""} fill="${HINT}" fill-opacity="${id === "photo" ? 0.05 : 0.12}" stroke="${HINT}" stroke-opacity="0.7" stroke-dasharray="5 4"/>`
    + (shown ? `<text x="${x}" y="${Math.round((z.y + z.h / 2 + size * 0.35) * 10) / 10}" text-anchor="${anchor}" font-family="Montserrat, Arial, sans-serif" font-weight="${z.weight ?? 800}" font-size="${size}" fill="${z.color ?? "#FFFFFF"}">${esc(said)}</text>` : "")
    + `</g>${shown ? "" : `<text id="label-${id}" x="${z.x + 4}" y="${Math.round(z.y + label * 1.1)}" font-family="Arial, sans-serif" font-size="${label}" fill="${HINT}">${esc(words.zones?.[id] ?? id)}</text>`}`;
}
/**
 * The drawing to start from, as an SVG with named layers: what SPLATS shows today, the places of the live texts, and what to know before drawing.
 * @param {string} part @param {{ zones?: Record<string, string>, sample?: Record<string, string>, free?: Record<string, string>, notes?: string[] }} [words] @param {{ notes?: boolean }} [o] `notes`: false for a picture, that has nothing outside its page
 */
export function template(part, words = {}, { notes: said = true } = {}) {
  const p = PARTS[part], g = (id, inner) => (inner ? `<g id="${id}">${inner}</g>\n` : ""), notes = words.notes ?? [];
  const free = (p.free ?? []).map((f) => `<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" fill="#FF3B4E" fill-opacity="0.14" stroke="#FF3B4E" stroke-dasharray="10 6"/><text x="${f.x + f.w / 2}" y="${f.y + f.h / 2}" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" fill="#FF3B4E">${esc(words.free?.[f.is] ?? f.is)}</text>`).join("");
  // Under the drawing, outside the page: read in the drawing program, never on air.
  const help = !said ? "" : notes.map((n, i) => `<text x="0" y="${p.h + 40 + i * 26}" font-family="Arial, sans-serif" font-size="17" fill="#8A8A96">${esc(n)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.w} ${p.h}" width="${p.w}" height="${p.h}">\n`
    + g("background", p.under) + INKS.map((k) => g(`color-${k}`, p[k])).join("") + g("front", p.over)
    + `<g id="zones">\n${Object.entries(p.zones).map(([id, z]) => place(id, z, words)).join("\n")}\n</g>\n` + g("guides", free + help) + "</svg>\n";
}

// ---------------------------------------------------------------- what comes back
/** The name of a layer as it was given in the template, whatever the drawing program made of it: "name-a", "name-a_1_", "name_x2D_a", "name-a-2", "Name A". */
export function plainId(id) {
  const s = String(id ?? "").replace(/_x([0-9A-Fa-f]{2,4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16))).trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/^-+|-+$/g, "");
  const known = (x) => (x in ZONES || /^(color-(a|b|winner|accent)|zones|guides|front|background)$/.test(x) ? x : null);
  for (let x = s;;) {
    const hit = known(x);
    if (hit) return hit;
    const cut = x.replace(/-\d+$/, "");
    if (cut === x) return null;
    x = cut;
  }
}
/** Whether a file has the shape of its part: the size does not matter, only that nothing is stretched. */
export const fits = (part, w, h) => w > 0 && h > 0 && Math.abs(w / h / (PARTS[part].w / PARTS[part].h) - 1) < 0.02;

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour of a text on a colour that changes with the teams: its own while it can be read, else white or nearly black. @param {string} own @param {string} under */
export function readable(own, under) {
  const [x, y] = [lum(own), lum(under)].sort((a, b) => b - a);
  return (x + 0.05) / (y + 0.05) >= 2.6 ? own : 1.05 / (lum(under) + 0.05) >= 3.2 ? "#FFFFFF" : "#0D0D0F";
}

const WEIGHTS = [["thin", 100], ["extralight", 200], ["ultralight", 200], ["light", 300], ["regular", 400], ["roman", 400], ["book", 400], ["medium", 500], ["semibold", 600], ["demibold", 600], ["demi", 600], ["extrabold", 800], ["ultrabold", 800], ["bold", 700], ["black", 900], ["heavy", 900]];
/** A font as a drawing names it: "Montserrat-Black" is the family Montserrat, at 900. @param {string} family the first of the list, or all of it @param {number} weight */
export function fontOf(family, weight) {
  const first = String(family ?? "").split(",")[0].replace(/["']/g, "").trim(), [, name, cut = ""] = /^(.*?)(?:-(\w+))?$/.exec(first) ?? [], w = WEIGHTS.find(([k]) => cut.toLowerCase().replace(/(italic|oblique|mt|ps)$/g, "").endsWith(k));
  // Only a cut that is one: "Noto-Sans" keeps its name.
  return cut && !w && !/^(italic|oblique)$/i.test(cut) ? { font: first, weight } : { font: name.replace(/([a-z])([A-Z])/g, "$1 $2"), weight: w ? w[1] : weight };
}
/** The side a text is on in its place, from the room left on each side of it. */
export function sideOf(z, text) {
  const l = text.x - z.x, r = z.x + z.w - text.x - text.w;
  return Math.abs(l - r) <= Math.max(6, z.w * 0.06) ? "c" : l < r ? "l" : "r";
}
