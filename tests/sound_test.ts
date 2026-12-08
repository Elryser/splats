import { assertEquals } from "./_assert.ts";
import { audioKind, lossChime } from "../app/coach/sound.ts";

Deno.test("the stop-loss chime is a short, valid WAV of SPLATS's own", () => {
  const w = lossChime();
  const v = new DataView(w.buffer, w.byteOffset, w.byteLength);
  const txt = (o: number, n: number) => String.fromCharCode(...w.slice(o, o + n));
  assertEquals([txt(0, 4), txt(8, 4), txt(12, 4), txt(36, 4)], ["RIFF", "WAVE", "fmt ", "data"]);
  assertEquals([v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true)], [1, 44100, 16]); // mono, 44.1 kHz, 16-bit
  const seconds = v.getUint32(40, true) / 2 / 44100;
  assertEquals(seconds > 0.3 && seconds < 1.2, true);
  assertEquals(v.getUint32(4, true), w.byteLength - 8);
});

Deno.test("a chosen sound must really be a WAV or an MP3", () => {
  const wav = new Uint8Array([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WAVE")]);
  assertEquals(audioKind(wav), "wav");
  assertEquals(audioKind(new Uint8Array([0x49, 0x44, 0x33, 4, 0])), "mp3"); // ID3 tag
  assertEquals(audioKind(new Uint8Array([0xff, 0xfb, 0x90, 0x44])), "mp3"); // MPEG frame
  assertEquals(audioKind(new TextEncoder().encode("<html>")), null);
  assertEquals(audioKind(new Uint8Array([0x4d, 0x5a])), null); // an .exe is not a sound
});
