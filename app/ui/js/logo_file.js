// A picture chosen on the PC, made small enough to be kept with the show (1.6): 256 px at most, transparent.
import { h } from "./dom.js";

const SIDE = 256, MAX = 190_000;

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || SIDE, hgt = img.naturalHeight || SIDE, k = Math.min(1, SIDE / Math.max(w, hgt));
    const c = document.createElement("canvas");
    [c.width, c.height] = [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hgt * k))];
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/webp", 0.9);
    return data.length <= MAX ? data : c.toDataURL("image/webp", 0.6);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A button that opens the PC's files; `onData` gets the picture, `onBad` when it cannot be read. */
export function fileButton(label, onData, onBad) {
  const pick = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/svg+xml", class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
  pick.addEventListener("change", async () => {
    if (!pick.files[0]) return;
    try {
      onData(await shrink(pick.files[0]));
    } catch {
      onBad();
    }
  });
  return h("span", {}, pick, h("button", { type: "button", class: "btn-small", onClick: () => pick.click() }, label));
}
