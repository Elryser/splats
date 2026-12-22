// The picture of an achievement (1.9): 1200 × 630, drawn in the browser, to post anywhere.
import { t } from "./i18n.js";
import { INK, markSize, SHAPES, TONES } from "./ach_badge.js";

const W = 1200, H = 630;
const loadImg = (src) => new Promise((ok) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => ok(null);
  i.src = src;
});
/** The words cut into lines no wider than `max`. */
function wrap(g, text, max) {
  const spaced = /\s/.test(text.trim()), out = [""];
  for (const w of spaced ? text.split(/\s+/) : [...text]) {
    const next = out[out.length - 1] ? `${out[out.length - 1]}${spaced ? " " : ""}${w}` : w;
    if (out[out.length - 1] && g.measureText(next).width > max) out.push(w);
    else out[out.length - 1] = next;
  }
  return out;
}

/** `who`: the player's name, or null; `where`: the weapon, the map and the day, one line each. */
export async function drawAchievement(a, { who = null, where = [] } = {}) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d"), font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || "sans-serif", tone = TONES[a.tier];
  await Promise.all(["900 60px", "700 26px", "800 24px"].map((f) => document.fonts?.load(`${f} ${font}`)));
  g.fillStyle = tone;
  g.fillRect(0, 0, W, H);
  // The badge, larger than the picture.
  g.save();
  g.translate(-52, -10);
  g.scale(9, 9);
  const p = new Path2D(SHAPES[a.fam]);
  g.fillStyle = g.strokeStyle = INK;
  g.lineWidth = 5;
  g.lineJoin = "round";
  g.fill(p);
  g.stroke(p);
  const s = markSize(a.mark);
  g.fillStyle = tone;
  g.textAlign = "center";
  g.font = `900 ${s}px ${font}`;
  g.fillText(a.mark, 36, 36 + s * 0.355);
  g.restore();
  // The words.
  const x = 690, max = W - x - 56;
  g.fillStyle = INK;
  g.textAlign = "left";
  g.font = `800 24px ${font}`;
  g.fillText(t("ach.unlocked"), x, 104);
  let size = 68, lines;
  do g.font = `900 ${size -= 4}px ${font}`;
  while (((lines = wrap(g, a.name, max)).length > 2 || lines.some((l) => g.measureText(l).width > max)) && size > 32);
  let y = 104;
  for (const l of lines) g.fillText(l, x, y += size * 1.08);
  g.font = `700 26px ${font}`;
  y += 14;
  for (const l of wrap(g, a.desc, max).slice(0, 4)) g.fillText(l, x, y += 35);
  g.font = `700 22px ${font}`;
  const under = [who, ...where].filter(Boolean).flatMap((l) => wrap(g, l, max)).slice(0, 4);
  under.forEach((l, i) => g.fillText(l, x, 494 - (under.length - 1 - i) * 31));
  g.beginPath();
  g.roundRect(x, 526, 208, 62, 16);
  g.fill();
  const logo = await loadImg("brand/logo.svg");
  if (logo) g.drawImage(logo, x + 20, 539, 168, 36);
  g.font = `900 28px ${font}`;
  g.textAlign = "right";
  g.fillText(t("ach.points", { n: a.pts }), W - 56, 567);
  return c;
}
