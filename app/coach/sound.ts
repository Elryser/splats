// Stop-loss sound (1.3.3): played by the tray launcher with the losing streak notification, so it is heard from
// the console. SPLATS's own two-note chime by default (made here, no sound file shipped), or a WAV/MP3 the
// player chooses, kept in <data>/sounds.
import { join } from "node:path";

export const SOUND_MAX_BYTES = 2_000_000;
const RATE = 44100;

/** Two soft notes going down (E5, then C5): "a pause?", not a buzzer. 16-bit mono WAV. */
export function lossChime(): Uint8Array {
  const notes = [{ f: 659.25, d: 0.17 }, { f: 523.25, d: 0.34 }];
  const gap = Math.round(0.03 * RATE);
  const total = notes.reduce((a, n) => a + Math.round(n.d * RATE), 0) + gap;
  const pcm = new Int16Array(total);
  let at = 0;
  notes.forEach((n, k) => {
    const len = Math.round(n.d * RATE);
    for (let i = 0; i < len; i++) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.012) * Math.exp(-t * (k ? 6 : 9)); // quick attack, soft fade
      const v = 0.32 * env * (Math.sin(2 * Math.PI * n.f * t) + 0.25 * Math.sin(4 * Math.PI * n.f * t));
      pcm[at + i] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
    }
    at += len + (k === 0 ? gap : 0);
  });
  return wav(pcm);
}

/** 16-bit mono WAV. */
function wav(pcm: Int16Array): Uint8Array {
  const out = new Uint8Array(44 + pcm.length * 2);
  const v = new DataView(out.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, out.length - 8, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
  return out;
}

/** The sound of an achievement (1.9): a drop of ink going up, then clear notes. Two for bronze, five for diamond. */
const NOTES = [587.33, 880, 1174.66, 1479.98, 1760], STEP = 0.105, FIRST = 0.07;
export type UnlockTier = "b" | "a" | "o" | "d";
export function unlockChime(tier: UnlockTier): Uint8Array {
  const n = { b: 2, a: 3, o: 4, d: 5 }[tier], tail = { b: 0.85, a: 0.85, o: 1.15, d: 1.5 }[tier];
  const s = new Float32Array(Math.round((FIRST + (n - 1) * STEP + tail) * RATE));
  const add = (at: number, len: number, f: (t: number) => number) => {
    const from = Math.round(at * RATE), l = Math.min(s.length - from, Math.round(len * RATE));
    for (let i = 0; i < l; i++) s[from + i] += f(i / RATE);
  };
  let ph = 0;
  add(0, 0.09, (t) => {
    ph += 2 * Math.PI * (170 + 520 * Math.pow(t / 0.09, 1.7)) / RATE;
    return 0.5 * Math.sin(ph) * Math.min(1, t / 0.004) * Math.pow(1 - t / 0.09, 0.8);
  });
  const bell = (f: number, vol: number, fall: number) => (t: number) => {
    const w = 2 * Math.PI * f * t, e = (k: number) => Math.exp(-t * fall * k);
    return vol * Math.min(1, t / 0.003) * (Math.sin(w) * e(1) + 0.32 * Math.sin(2 * w) * e(1.8) + 0.16 * Math.sin(3.01 * w) * e(3.5) + 0.1 * Math.sin(5.4 * w) * e(9));
  };
  const end = FIRST + (n - 1) * STEP;
  for (let k = 0; k < n; k++) add(FIRST + k * STEP, tail, k === n - 1 ? bell(NOTES[k], 0.5, tier === "d" ? 3 : 4.2) : bell(NOTES[k], 0.36, 7));
  if (n >= 4) for (const f of NOTES.slice(0, 2)) add(end, tail, bell(f, 0.2, 3.4)); // a chord to end gold and diamond
  if (n === 5) for (let k = 0; k < 7; k++) add(end + 0.12 + k * 0.075, 0.5, bell(NOTES[2 + k % 3] * 2, 0.09 * (1 - k / 9), 9)); // the sparkle
  const echo = Math.round(0.093 * RATE);
  for (let i = echo; i < s.length; i++) s[i] += 0.24 * s[i - echo];
  // The four as loud as each other: the same level over the first 0.8 second.
  const w = Math.min(s.length, Math.round(0.8 * RATE)), fade = Math.round(0.06 * RATE);
  let power = 0;
  for (let i = 0; i < w; i++) power += s[i] * s[i];
  const g = 0.12 / Math.sqrt(power / w);
  return wav(Int16Array.from(s, (v, i) => Math.round(0.62 * Math.tanh(v * g / 0.62) * Math.min(1, (s.length - i) / fade) * 32767)));
}

/** The achievement's sound as a file for the launcher, written on first use. */
export async function unlockSoundFile(dataDir: string, tier: UnlockTier): Promise<string> {
  const p = join(soundDir(dataDir), `unlock1-${tier}.wav`);
  try {
    await Deno.stat(p);
  } catch {
    await Deno.mkdir(soundDir(dataDir), { recursive: true });
    await Deno.writeFile(p, unlockChime(tier));
  }
  return p;
}

/** "wav" or "mp3" from the file's first bytes (not its name), else null. */
export function audioKind(b: Uint8Array): "wav" | "mp3" | null {
  const txt = (o: number, n: number) => String.fromCharCode(...b.slice(o, o + n));
  if (b.length >= 12 && txt(0, 4) === "RIFF" && txt(8, 4) === "WAVE") return "wav";
  if (b.length >= 3 && txt(0, 3) === "ID3") return "mp3";
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return "mp3";
  return null;
}

export const soundDir = (dataDir: string) => join(dataDir, "sounds");

/** The chosen sound if there is one, else SPLATS's chime (written on first use). */
export async function lossSoundFile(dataDir: string): Promise<string> {
  const dir = soundDir(dataDir);
  for (const ext of ["wav", "mp3"]) {
    const p = join(dir, `custom.${ext}`);
    try {
      if ((await Deno.stat(p)).isFile) return p;
    } catch { /* not chosen */ }
  }
  const chime = join(dir, "stoploss.wav");
  try {
    await Deno.stat(chime);
  } catch {
    await Deno.mkdir(dir, { recursive: true });
    await Deno.writeFile(chime, lossChime());
  }
  return chime;
}

/** Keeps the player's sound (replacing any earlier one); null when it is not a WAV or MP3 or is too big. */
export async function saveCustomSound(dataDir: string, bytes: Uint8Array): Promise<"wav" | "mp3" | null> {
  const kind = audioKind(bytes);
  if (!kind || bytes.length > SOUND_MAX_BYTES) return null;
  const dir = soundDir(dataDir);
  await Deno.mkdir(dir, { recursive: true });
  await removeCustomSound(dataDir);
  await Deno.writeFile(join(dir, `custom.${kind}`), bytes);
  return kind;
}

export async function removeCustomSound(dataDir: string): Promise<void> {
  for (const ext of ["wav", "mp3"]) {
    try {
      await Deno.remove(join(soundDir(dataDir), `custom.${ext}`));
    } catch { /* none */ }
  }
}
