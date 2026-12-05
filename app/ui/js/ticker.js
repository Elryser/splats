// The LED ticker as a continuous ribbon: segments stream from right to left at a constant speed, and new
// content is appended behind what is showing, never swapped in place — so it never jumps or restarts,
// even when the rotations or the session change, or when you move between pages.
import { h } from "./dom.js";

const SPEED = 110; // px per second

export function createTicker(host) {
  const box = h("div", { class: "ticker", role: "status" });
  const track = h("div", { class: "ticker-track live", "aria-hidden": "true" });
  box.append(track);
  host.replaceChildren(box);
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let normal = null; // () => Node: the regular content, rebuilt each time it is appended
  const queue = []; // one-off segments (Deep Cut), played once, in order
  let x = null;
  let last = 0;
  let raf = 0;

  const append = () => {
    const seg = queue.length ? queue.shift() : normal?.();
    if (!seg) return false;
    track.append(seg);
    return true;
  };

  const frame = (now) => {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const width = box.clientWidth;
    if (x === null) x = width; // the first content enters from the right edge
    x -= SPEED * dt;
    // Segments that have fully left on the left are dropped; the ribbon keeps two screens ahead.
    let first = track.firstElementChild;
    while (first && x + first.offsetWidth < 0) {
      x += first.offsetWidth;
      first.remove();
      first = track.firstElementChild;
    }
    for (let i = 0; i < 12 && x + track.scrollWidth < width * 2; i++) if (!append()) break;
    track.style.transform = `translateX(${x}px)`;
    raf = requestAnimationFrame(frame);
  };

  return {
    element: host,
    /** The regular content (a builder, called each time a copy is appended) and its text for screen readers. */
    setNormal(builder, label) {
      normal = builder;
      box.setAttribute("aria-label", label);
      if (reduced) {
        track.replaceChildren(builder());
        return;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    },
    /** A one-off segment, shown once right after what is already queued. */
    say(segment) {
      if (reduced) return;
      queue.push(segment);
      if (!raf) raf = requestAnimationFrame(frame);
    },
  };
}
