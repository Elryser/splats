// A name as the game writes it (1.9.6), drawn from its few points: what shows while nobody has said what it reads.
import { h } from "./dom.js";
import { CAP, ROWS, unpack } from "./vision/names.js";

/** Blank rows above the capitals and under the longest letters. */
const TOP = Math.floor(CAP) - 1, TALL = ROWS - TOP;

/** @param {{ w: number, px: string } | null | undefined} tag @param {string} [label] what is said to those who do not see it */
export function nameTag(tag, label = "") {
  if (!tag) return null;
  const c = h("canvas", { class: "ntag", width: tag.w, height: TALL, role: "img", "aria-label": label }), g = c.getContext("2d");
  c.style.aspectRatio = `${tag.w} / ${TALL}`;
  // The colour of the text around it, once it is on the page: white letters would vanish on a light theme.
  const paint = () => {
    const ink = getComputedStyle(c).color.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255], px = g.createImageData(tag.w, TALL), dots = unpack(tag);
    for (let i = 0; i < tag.w; i++) for (let j = 0; j < TALL; j++) {
      const p = (j * tag.w + i) * 4;
      for (let k = 0; k < 3; k++) px.data[p + k] = ink[k];
      px.data[p + 3] = dots[i * ROWS + j + TOP] * 85;
    }
    g.putImageData(px, 0, 0);
  };
  requestAnimationFrame(paint);
  return c;
}
