// Reading what the player has drawn for the screen given to OBS (1.9.7), in the page and nowhere else. A drawing (SVG) is taken apart: the named places are
// measured and taken off, the layers that wear the colours of the teams become masks, the rest becomes pictures. A picture (PNG, JPEG, WebP) keeps the
// places of its template. A moving one (WebM, GIF…) is kept as it is. Nothing of a drawing is ever put on air as such: only pictures made here.
import { fits, fontOf, INKS, PARTS, plainId, readable, sideOf, template, ZONES } from "./skin.js";

const MAX = 25_000_000, QUALITY = 0.95;
/** What is wrong with a file: `code` is a word of studio.skin.e. */
export class SkinError extends Error {
  constructor(code, more = {}) {
    super(code);
    this.code = code;
    this.more = more;
  }
}

const has = (b, at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
const holds = (b, s, upTo = 4000) => {
  for (let i = 0; i < Math.min(b.length, upTo); i++) if (has(b, i, s)) return true;
  return false;
};
/** @param {Uint8Array} b @returns {"svg" | "still" | "moving" | "video" | null} */
export function sortOf(b) {
  if ((b[0] === 0x1a && b[1] === 0x45) || has(b, 4, "ftyp")) return "video";
  if (has(b, 0, "GIF8") || (has(b, 0, "RIFF") && has(b, 8, "WEBP") && holds(b, "ANIM", 200)) || (b[0] === 0x89 && has(b, 1, "PNG") && holds(b, "acTL"))) return "moving";
  if ((b[0] === 0x89 && has(b, 1, "PNG")) || (b[0] === 0xff && b[1] === 0xd8) || (has(b, 0, "RIFF") && has(b, 8, "WEBP"))) return "still";
  return /<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 60_000))) ? "svg" : null;
}

const canvasOf = (w, h) => {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
};
/** A picture of one, null when nothing of it can be seen. @returns {Promise<Blob | null>} */
async function blobOf(canvas) {
  // Every dot is looked at: a thin line of colour is one too.
  const px = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
  let some = false;
  for (let i = 3; i < px.length && !some; i += 4) some = px[i] > 8;
  if (!some) return null;
  return await new Promise((ok) => canvas.toBlob(ok, "image/webp", QUALITY));
}
async function loaded(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

// ---------------------------------------------------------------- a drawing
const LEAF = "path,rect,circle,ellipse,line,polyline,polygon,text,image,use", ASIDE = "defs,clipPath,mask,pattern,symbol,marker,linearGradient,radialGradient,style,metadata";
/** Nothing that runs, nothing that is fetched. @param {Document} doc @returns {number} pictures the file only points at: they are not in it */
function clean(doc) {
  let linked = 0;
  for (const el of [...doc.querySelectorAll("script,foreignObject,iframe,object,embed,audio,video,animate,animateMotion,animateTransform,set,handler,a[href]")]) el.localName === "a" ? el.replaceWith(...el.childNodes) : el.remove();
  for (const el of [doc.documentElement, ...doc.querySelectorAll("*")]) {
    for (const a of [...el.attributes]) {
      if (/^on/i.test(a.localName)) el.removeAttributeNode(a);
      else if (a.localName === "href" && !/^#|^data:image\/(png|jpe?g|webp|gif);/i.test(a.value.trim())) {
        if (el.localName === "image") linked++;
        el.removeAttributeNode(a);
      } else if (/url\(\s*["']?(?!["']?#)/i.test(a.value) && !/data:image/i.test(a.value)) el.removeAttributeNode(a);
    }
  }
  for (const s of doc.querySelectorAll("style")) s.textContent = String(s.textContent).replace(/@import[^;]+;?/gi, "").replace(/url\(\s*["']?(?!["']?(#|data:))[^)]*\)/gi, "none");
  return linked;
}
const nameOf = (el) => plainId(el.getAttribute("id")) ?? plainId(el.getAttribute("data-name")) ?? plainId(el.getAttributeNS("http://www.inkscape.org/namespaces/inkscape", "label"));
const hexOf = (rgb) => {
  const m = /rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)/.exec(rgb);
  return m ? `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase() : null;
};
/** The box of an element in the dots of the template, without its line. */
function boxOf(el) {
  const b = el.getBBox(), m = el.getScreenCTM(), o = el.ownerSVGElement.getBoundingClientRect(), p = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => [m.a * x + m.c * y + m.e - o.left, m.b * x + m.d * y + m.f - o.top]);
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), r = (v) => Math.round(v * 10) / 10;
  return { x: r(Math.min(...xs)), y: r(Math.min(...ys)), w: r(Math.max(...xs) - Math.min(...xs)), h: r(Math.max(...ys) - Math.min(...ys)) };
}
/** One place as it is drawn: the box says where, the text says how. @param {Element} el @param {string} id @param {any} dflt the same place in the template */
function placeOf(el, id, dflt) {
  const all = [el, ...el.querySelectorAll("*")], shape = /** @type {any} */ (all.find((x) => /^(rect|path|polygon|ellipse|circle|image)$/.test(x.localName))), said = /** @type {any} */ (all.find((x) => x.localName === "text" && String(x.textContent).trim()));
  if (!shape && !said) return null;
  const words = said && boxOf(said), z = shape ? boxOf(shape) : { ...words, x: words.x - words.w * 0.3, w: words.w * 1.6 };
  if (!(z.w > 1 && z.h > 1)) return null;
  if (shape?.localName === "rect" && Number(shape.getAttribute("rx"))) z.round = Math.round(Number(shape.getAttribute("rx")) * Math.hypot(shape.getScreenCTM().a, shape.getScreenCTM().b));
  if (!said) return { ...z, ...(dflt?.size ? { size: dflt.size, color: dflt.color, weight: dflt.weight, align: dflt.align } : {}) };
  const run = said.querySelector("tspan") ?? said, s = getComputedStyle(run), m = run.getScreenCTM(), anchor = getComputedStyle(said).textAnchor;
  return { ...z, size: Math.round(parseFloat(s.fontSize) * Math.hypot(m.c, m.d) * 10) / 10, color: hexOf(s.fill) ?? dflt?.color ?? "#FFFFFF", ...fontOf(s.fontFamily, Number(s.fontWeight) || 400), align: anchor === "middle" ? "c" : anchor === "end" ? "r" : sideOf(z, words) };
}

/** The drawing cut into its layers. @param {SVGSVGElement} svg measured in the page @param {number} w @param {number} h @param {number} k dots for one of the template */
async function layersOf(svg, w, h, k) {
  const inkAt = (el) => {
    for (let x = el; x && x !== svg; x = x.parentElement) {
      const n = nameOf(x);
      if (n?.startsWith("color-")) return n.slice(6);
    }
    return null;
  };
  const leaves = [...svg.querySelectorAll(LEAF)].filter((x) => !x.closest(ASIDE)), firstInk = leaves.findIndex((x) => inkAt(x));
  leaves.forEach((x, i) => x.setAttribute("data-leaf", `${i}`));
  const only = async (keep) => {
    const c = /** @type {SVGSVGElement} */ (svg.cloneNode(true));
    for (const x of c.querySelectorAll("[data-leaf]")) keep(Number(x.getAttribute("data-leaf"))) ? x.removeAttribute("data-leaf") : x.remove();
    c.setAttribute("width", `${w * k}`);
    c.setAttribute("height", `${h * k}`);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml" })), out = canvasOf(w * k, h * k);
    try {
      /** @type {CanvasRenderingContext2D} */ (out.getContext("2d")).drawImage(await loaded(url), 0, 0, out.width, out.height);
    } finally {
      URL.revokeObjectURL(url);
    }
    return out;
  };
  const inks = leaves.map(inkAt), out = {};
  out.under = await only((i) => !inks[i] && (firstInk < 0 || i < firstInk));
  for (const ink of INKS) if (inks.includes(ink)) out[ink] = await only((i) => inks[i] === ink);
  if (firstInk >= 0) out.over = await only((i) => !inks[i] && i > firstInk);
  return out;
}
/** Which colour of the set lies under the middle of a place. */
function inkUnder(z, canvases, k) {
  for (const ink of ["accent", "winner", "b", "a"]) {
    const g = canvases[ink]?.getContext("2d", { willReadFrequently: true });
    if (!g) continue;
    const x = Math.round((z.x + z.w / 2) * k), y = Math.round((z.y + z.h / 2) * k);
    if (x >= 0 && y >= 0 && x < canvases[ink].width && y < canvases[ink].height && g.getImageData(x, y, 1, 1).data[3] > 128) return ink;
  }
  return null;
}

/** @param {string} source @param {string} part @param {(svg: SVGSVGElement, w: number, h: number, k: number, linked: number) => Promise<any>} fn */
async function opened(source, part, fn) {
  const { w, h, k } = PARTS[part], doc = new DOMParser().parseFromString(source, "image/svg+xml"), root = doc.documentElement;
  if (root.localName !== "svg" || doc.querySelector("parsererror")) throw new SkinError("bad");
  const linked = clean(doc), px = (v) => parseFloat(String(v ?? "")) || 0;
  let vb = String(root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || !vb.every(Number.isFinite) || !(vb[2] > 0 && vb[3] > 0)) vb = [0, 0, px(root.getAttribute("width")), px(root.getAttribute("height"))];
  if (!fits(part, vb[2], vb[3])) throw new SkinError("size", { w: Math.round(vb[2]), h: Math.round(vb[3]) });
  for (const [a, v] of Object.entries({ viewBox: vb.join(" "), width: w, height: h, preserveAspectRatio: "none" })) root.setAttribute(a, `${v}`);
  root.removeAttribute("style");
  // Measured in the page, out of sight, where its styles touch nothing else.
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}px;height:${h}px;visibility:hidden;pointer-events:none`;
  const svg = /** @type {any} */ (document.importNode(root, true));
  host.attachShadow({ mode: "open" }).append(svg);
  document.body.append(host);
  try {
    return await fn(svg, w, h, k, linked);
  } finally {
    host.remove();
  }
}
const readDrawing = (source, part) => opened(source, part, async (svg, w, h, k, linked) => {
  await document.fonts?.ready;
  const zones = {}, dflt = PARTS[part].zones;
  for (const el of svg.querySelectorAll("[id],[data-name]")) {
    const id = nameOf(el);
    if (!id || !(id in ZONES) || zones[id] || el.closest("defs")) continue;
    const z = placeOf(el, id, dflt[id]);
    if (z) zones[id] = z;
  }
  // The places, their names and the notes are for the eyes of who draws.
  for (const el of [...svg.querySelectorAll("[id],[data-name]")]) if (/^(zones|guides)$/.test(nameOf(el) ?? "") || (nameOf(el) ?? "") in ZONES || /^label-/.test(el.id)) el.remove();
  const canvases = await layersOf(svg, w, h, k), layers = {};
  for (const [name, z] of Object.entries(zones)) z.on = inkUnder(z, canvases, k);
  for (const [name, c] of Object.entries(canvases)) {
    const b = await blobOf(c);
    if (b) layers[name] = b;
  }
  if (!Object.keys(layers).length) throw new SkinError("empty");
  return { layers, zones, from: "drawing", linked };
});

// ---------------------------------------------------------------- a picture
/** A picture says nothing of its texts: each one is white or nearly black, whichever is read best on what lies under it. Where the picture lets the colour of
 * a team through, that colour decides. @param {Record<string, any>} zones @param {CanvasRenderingContext2D} g @param {number} q */
function seen(zones, g, q) {
  return Object.fromEntries(Object.entries(zones).map(([id, z]) => {
    if (!z.size) return [id, z];
    const { data } = g.getImageData(Math.round(z.x * q), Math.round(z.y * q), Math.max(1, Math.round(z.w * q)), Math.max(1, Math.round(z.h * q))), sum = [0, 0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 4; c++) sum[c] += c < 3 ? data[i + c] * data[i + 3] : data[i + 3];
    if (sum[3] / (data.length / 4) < 150) return [id, z];
    const hex = `#${sum.slice(0, 3).map((v) => Math.round(v / sum[3]).toString(16).padStart(2, "0")).join("")}`;
    return [id, { ...z, on: null, color: readable("#FFFFFF", hex) }];
  }));
}
/** The places and the colours of a template, for a picture that has neither. */
async function plain(part) {
  if (PARTS[part].whole) return { layers: {}, zones: {} };
  const d = await readDrawing(template(part), part), { under: _, over: __, ...inks } = d.layers;
  return { layers: inks, zones: Object.fromEntries(Object.entries(PARTS[part].zones).map(([id, z]) => [id, { ...z, on: d.zones[id]?.on ?? null }])) };
}
async function readPicture(blob, part, sort) {
  const url = URL.createObjectURL(blob), { w, h, k } = PARTS[part];
  try {
    let iw, ih, img = null;
    if (sort === "video") {
      const v = document.createElement("video");
      await new Promise((ok, no) => {
        v.onloadedmetadata = ok;
        v.onerror = () => no(new SkinError("bad"));
        v.src = url;
      });
      [iw, ih] = [v.videoWidth, v.videoHeight];
    } else {
      img = await loaded(url).catch(() => {
        throw new SkinError("bad");
      });
      [iw, ih] = [img.naturalWidth, img.naturalHeight];
    }
    if (!fits(part, iw, ih)) throw new SkinError("size", { w: iw, h: ih });
    const base = await plain(part);
    if (sort !== "still") return { layers: { ...base.layers, over: blob }, zones: base.zones, from: "moving", linked: 0 };
    const q = Math.min(k, Math.max(1, iw / w)), c = canvasOf(w * q, h * q), g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
    g.imageSmoothingQuality = "high";
    g.drawImage(/** @type {HTMLImageElement} */ (img), 0, 0, c.width, c.height);
    const over = await blobOf(c);
    if (!over) throw new SkinError("empty");
    return { layers: { ...base.layers, over }, zones: seen(base.zones, g, q), from: "picture", linked: 0 };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * What the player gives for a part of the screen, ready to be kept. @param {File | Blob} file @param {string} part
 * @returns {Promise<{ layers: Record<string, Blob>, zones: Record<string, any>, from: "drawing" | "picture" | "moving", linked: number }>}
 */
export async function readSkin(file, part) {
  if (file.size > MAX) throw new SkinError("big", { mb: Math.round(MAX / 1_000_000) });
  const bytes = new Uint8Array(await file.arrayBuffer()), sort = sortOf(bytes);
  if (!sort) throw new SkinError("type");
  if (sort === "svg") return await readDrawing(new TextDecoder().decode(bytes), part);
  return await readPicture(new Blob([bytes], { type: file.type }), part, sort);
}
/** The template as a picture, for the programs that do not open drawings. @param {string} part @param {any} words @returns {Promise<Blob>} */
export async function picture(part, words) {
  const { w, h, k } = PARTS[part], url = URL.createObjectURL(new Blob([await dressedFonts(template(part, words, { notes: false }))], { type: "image/svg+xml" })), c = canvasOf(w * k, h * k);
  try {
    /** @type {CanvasRenderingContext2D} */ (c.getContext("2d")).drawImage(await loaded(url), 0, 0, c.width, c.height);
  } finally {
    URL.revokeObjectURL(url);
  }
  return await new Promise((ok) => c.toBlob((b) => ok(/** @type {Blob} */ (b)), "image/png"));
}
/** A drawing seen as a picture has no access to the fonts of the page: they go in it. */
async function dressedFonts(svg) {
  const faces = await Promise.all([700, 800, 900].map(async (n) => {
    const b = new Uint8Array(await (await fetch(new URL(`../fonts/montserrat-latin-${n}-normal.woff2`, import.meta.url))).arrayBuffer());
    let s = "";
    for (const v of b) s += String.fromCharCode(v);
    return `@font-face{font-family:"Montserrat";font-weight:${n};src:url(data:font/woff2;base64,${btoa(s)}) format("woff2")}`;
  })).catch(() => []);
  return svg.replace(/(<svg[^>]*>)/, `$1<style>${faces.join("")}</style>`);
}
