// A moment, or several in a row, as one small video to send (1.9.5): played once in a hidden player and recorded by the browser, with
// the drawings of the notes on the picture. Nothing is written anywhere before it is asked for; the file goes to the downloads.
import { paint } from "./film_draw.js";
import { fileTime } from "./vision/place.js";

const W = 1280, H = 720, FPS = 30;
/** What a message takes without a paid plan, with some room left. */
const MAX_BYTES = 9.2e6, BEST = 8e6, AUDIO = 128_000;
const TYPES = ["video/mp4;codecs=avc1.4D401F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
/** What this browser can write, or null. */
export const clipType = () => (typeof MediaRecorder === "undefined" ? null : TYPES.find((x) => MediaRecorder.isTypeSupported(x)) ?? null);
/** Bits a second so that the file stays small enough to be sent, never under what keeps the picture readable. */
export const bitrate = (sec) => Math.round(Math.max(2.4e6, Math.min(BEST, (MAX_BYTES * 8) / Math.max(1, sec) - AUDIO)));
/** A name every system takes, without what a message would change. */
export const fileName = (words) => `SPLATS ${words}`.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 90);

/** Moments that touch become one, so that nothing is shown twice. @param {{ clip: any, from: number, to: number }[]} parts */
export function joined(parts) {
  const out = [];
  for (const p of [...parts].sort((a, b) => a.from - b.from)) {
    const o = out.at(-1);
    if (o && o.clip.id === p.clip.id && o.clip.start === p.clip.start && p.from <= o.to + 0.3) o.to = Math.max(o.to, p.to);
    else out.push({ ...p });
  }
  return out;
}

/**
 * @param {{ clip: any, from: number, to: number }[]} parts times of the match @param {{ signal: AbortSignal, onProgress?: (share: number) => void, sound?: boolean }} o
 * @returns {Promise<{ blob: Blob, ext: string } | null>} null when it was stopped
 */
export async function recordClip(parts, { signal, onProgress, sound = true }) {
  const type = clipType();
  if (!type) throw new Error("no_recorder");
  const list = joined(parts), total = list.reduce((n, p) => n + p.to - p.from, 0), canvas = document.createElement("canvas"), g = canvas.getContext("2d", { alpha: false });
  canvas.width = W;
  canvas.height = H;
  const v = document.createElement("video");
  v.preload = "auto";
  v.playsInline = true;
  // Heard by the recorder only, not in the room.
  const audio = new AudioContext(), out = audio.createMediaStreamDestination();
  audio.createMediaElementSource(v).connect(out);
  await audio.resume().catch(() => {});
  const stream = canvas.captureStream(FPS);
  if (sound) for (const track of out.stream.getAudioTracks()) stream.addTrack(track);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate(total), audioBitsPerSecond: AUDIO }), bits = [];
  rec.addEventListener("dataavailable", (e) => e.data.size && bits.push(e.data));
  const until = (el, name) => new Promise((ok, no) => {
    el.addEventListener(name, ok, { once: true });
    el.addEventListener("error", () => no(new Error("cant_play")), { once: true });
    signal.addEventListener("abort", () => ok(null), { once: true });
  });
  let shown = null, past = 0;
  try {
    for (const p of list) {
      if (signal.aborted) return null;
      const src = `/api/videos/${p.clip.id}`, a = p.clip.segs ? fileTime(p.clip.segs, p.from) : p.clip.start + p.from;
      if (a === null) continue;
      if (shown !== src) {
        v.src = shown = src;
        await until(v, "loadedmetadata");
      }
      const there = until(v, "seeked");
      v.currentTime = Math.max(0, a);
      await there;
      const len = p.to - p.from, marks = (p.clip.marks ?? []).filter((m) => m.draw?.length);
      const put = () => {
        const s = p.from + v.currentTime - a, note = marks.find((m) => s >= m.t - 0.2 && s <= m.t + 2.8), r = Math.min(W / (v.videoWidth || W), H / (v.videoHeight || H)), w = (v.videoWidth || W) * r, hgt = (v.videoHeight || H) * r;
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        g.drawImage(v, (W - w) / 2, (H - hgt) / 2, w, hgt);
        if (note) paint(g, note.draw, W, H, document.documentElement);
      };
      put();
      if (rec.state === "inactive") rec.start(500);
      else rec.resume();
      await v.play();
      await new Promise((ok) => {
        const turn = () => {
          if (signal.aborted || v.ended || v.currentTime >= a + len) return ok(null);
          put();
          onProgress?.(Math.min(1, (past + v.currentTime - a) / total));
          requestAnimationFrame(turn);
        };
        turn();
      });
      v.pause();
      if (rec.state === "recording") rec.pause();
      past += len;
    }
    if (rec.state === "inactive" || signal.aborted) return null;
    const done = until(rec, "stop");
    rec.stop();
    await done;
    return { blob: new Blob(bits, { type: type.split(";")[0] }), ext: type.startsWith("video/mp4") ? "mp4" : "webm" };
  } finally {
    if (rec.state !== "inactive") rec.stop();
    v.removeAttribute("src");
    v.load();
    audio.close().catch(() => {});
  }
}

/** Hands the file to the player's downloads. */
export function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
