// Finding a player by ear (1.9.2): Vosk writes ordinary words ("qui rit") where a name was said ("Kiri"). Names and what was
// heard are both reduced to about how they sound, then compared. Pure.

/** Roughly how a word sounds, in the languages written with our letters; kana all in hiragana. */
export function soundOf(s: string): string {
  let x = s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "");
  if (!/[a-z]/.test(x)) return x.replace(/[ーっ]/g, "");
  const rules: [RegExp, string][] = [
    [/ph/g, "f"], [/qu?/g, "k"], [/s?ch|sh/g, "S"], [/ck/g, "k"], [/c(?=[eiy])/g, "s"], [/c/g, "k"], [/x/g, "ks"], [/z/g, "s"], [/y/g, "i"], [/g(?=[ei])|dj/g, "j"], [/w/g, "u"],
    [/e?aux?|ots?$|o[ts]$/g, "o"], [/oo|ou/g, "u"], [/a[iy]|e[iy]|e[rtz]$|ee$/g, "e"], [/h/g, ""], [/(.)\1+/g, "$1"], [/(?<=..)[stdpe]+$/g, ""],
  ];
  for (const [re, to] of rules) x = x.replace(re, to);
  return x;
}
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** The name that sounds most like what was heard, among those met most (the first ones win a tie); null: none is close. */
export function alike(heard: string, names: string[]): string | null {
  const h = soundOf(heard);
  if (h.length < 2) return null;
  let best: string | null = null, top = 0.66;
  for (const n of names) {
    const s = soundOf(n);
    if (s.length < 2) continue;
    const v = 1 - distance(h, s) / Math.max(h.length, s.length) + (s[0] === h[0] ? 0.03 : 0);
    if (v > top) top = v, best = n;
  }
  return best;
}
