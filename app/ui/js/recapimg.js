// Recap image (spec §4 bis "Partage"): a 1200 × 675 PNG drawn in the browser, for a session or a season.
// Pictures come from the engine itself (/img/), so the canvas can be exported.
import { h } from "./dom.js";
import { t } from "./i18n.js";

export const W = 1200, H = 675;

/**
 * A blank image: the dark ground, the logo, and the player's name unless they hide it. Shared with the matches' (matchimg.js) and the
 * scrims' (setimg.js), which have their own size.
 */
export async function paper(name, hideName, w = W, hgt = H) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = hgt;
  const g = c.getContext("2d");
  await document.fonts?.ready;
  const css = getComputedStyle(document.documentElement), font = css.getPropertyValue("--font").trim() || "sans-serif";
  const lime = css.getPropertyValue("--win").trim() || "#D6F53D", orange = css.getPropertyValue("--loss").trim() || "#FF8A4C";
  // Background: dark with two ink splashes.
  g.fillStyle = "#121019";
  g.fillRect(0, 0, w, hgt);
  const blob = (x, y, r, col) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, hgt);
  };
  blob(w - 150, 80, 420, "rgba(124, 58, 237, 0.35)");
  blob(120, hgt - 35, 380, "rgba(198, 244, 50, 0.16)");
  g.fillStyle = "#fff";
  g.textBaseline = "alphabetic";
  // The logo (white, 604 × 130); the typed name only if the file cannot be read.
  const logo = await loadImg("brand/logo.svg");
  if (logo) g.drawImage(logo, 60, 52, 186, 40);
  else {
    g.font = `900 34px ${font}`;
    g.fillText("SPLATS", 60, 86);
  }
  if (!hideName && name) {
    g.font = `700 24px ${font}`;
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.textAlign = "right";
    g.fillText(name, w - 60, 86);
    g.textAlign = "left";
  }
  return { c, g, font, lime, orange };
}
export function foot(g, font, w = W, hgt = H) {
  g.font = `600 16px ${font}`;
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.textAlign = "right";
  g.fillText(t("app.notAffiliated"), w - 60, hgt - 40);
  g.textAlign = "left";
}

export function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });
}

/**
 * card = { kicker, title, name, big: { left, right } (wins / losses), lines: [{ label, value, tone }], weapons: [{ img, name }] }
 * tone: "win" | "loss" | null
 */
export async function drawRecap(card, hideName) {
  const { c, g, font, lime, orange } = await paper(card.name, hideName), body = font;
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.font = `800 20px ${body}`;
  g.fillText(card.kicker.toUpperCase(), 60, 140);
  g.fillStyle = "#fff";
  g.font = `900 52px ${font}`;
  g.fillText(card.title, 60, 200);
  // Wins – losses.
  g.font = `900 150px ${font}`;
  g.fillStyle = lime;
  const left = String(card.big.left);
  g.fillText(left, 60, 390);
  const lw = g.measureText(left).width;
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fillText("–", 60 + lw + 24, 390);
  const dw = g.measureText("–").width;
  g.fillStyle = orange;
  g.fillText(String(card.big.right), 60 + lw + dw + 48, 390);
  g.font = `800 22px ${body}`;
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.fillText(card.big.caption ?? "", 64, 430);
  // Lines on the right.
  let y = 270;
  for (const l of card.lines.slice(0, 5)) {
    g.font = `700 22px ${body}`;
    g.fillStyle = "rgba(255,255,255,0.7)";
    g.fillText(l.label, 700, y);
    g.font = `900 30px ${font}`;
    g.fillStyle = l.tone === "win" ? lime : l.tone === "loss" ? orange : "#fff";
    g.textAlign = "right";
    g.fillText(l.value, W - 60, y);
    g.textAlign = "left";
    y += 62;
  }
  // Weapons along the bottom.
  let x = 60;
  for (const w of card.weapons.slice(0, 4)) {
    const im = await loadImg(w.img);
    if (im) g.drawImage(im, x, 520, 96, 96);
    else {
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.beginPath();
      g.arc(x + 48, 568, 44, 0, Math.PI * 2);
      g.fill();
    }
    x += 116;
  }
  foot(g, body);
  return c;
}

/** A canvas on screen with what to do of it: hide one's name, download, copy. `draw(hide)` gives the canvas; `label`: what is hidden. */
export function imageBox(draw, fileName, onClose, label = t("share.hideName")) {
  const box = h("div", { class: "recap-box" }), hide = h("input", { type: "checkbox" });
  const show = async () => {
    const canvas = await draw(hide.checked);
    canvas.className = "recap-canvas";
    box.replaceChildren(
      canvas,
      h("div", { class: "patch-row" },
        h("label", { class: "check" }, hide, label),
        h("a", { class: "btn-small primary", href: canvas.toDataURL("image/png"), download: fileName }, t("share.download")),
        h("button", { type: "button", class: "btn-small", onClick: async (e) => {
          const button = e.target;
          try {
            const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            button.textContent = t("share.copied");
          } catch {
            button.textContent = t("share.copyFailed");
          }
        } }, t("share.copy")),
        onClose ? h("button", { type: "button", class: "btn-small", onClick: onClose }, t("team.cancel")) : null));
  };
  hide.addEventListener("change", show);
  return { el: box, ready: show() };
}

/** "Image" button: preview, hide-name option, download and copy. */
export function recapButton(build, fileName) {
  const box = h("div", { hidden: true });
  const open = async () => {
    const image = imageBox(async (hide) => await drawRecap(await build(), hide), fileName, () => (box.hidden = true));
    box.replaceChildren(image.el);
    box.hidden = false;
    await image.ready;
  };
  return { button: h("button", { type: "button", class: "btn-small", onClick: open }, t("share.image")), box };
}
