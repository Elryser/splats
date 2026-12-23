// The natural voices (1.9.1): the ones this browser has and Windows does not. While the player has chosen one, this window
// listens for the engine's sentences and says them, even behind another window. The engine falls back on Windows' voice.
const WEB = "web:", synth = globalThis.speechSynthesis;
let ear = null, heard = 0, kept = [];

/** The browser's voices; the list may come a moment after the page. */
export function browserVoices() {
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((ok) => {
    const end = () => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", end);
      ok(synth.getVoices());
    };
    const timer = setTimeout(end, 2000);
    synth.addEventListener("voiceschanged", end);
  });
}
/** The natural ones of a language, those of the same country first. */
export function naturalVoices(all, lang) {
  const two = lang.slice(0, 2).toLowerCase(), of = (v) => v.lang.replace("_", "-");
  return all.filter((v) => of(v).slice(0, 2).toLowerCase() === two && (!v.localService || /natural/i.test(v.name)))
    .sort((a, b) => Number(of(b) === lang) - Number(of(a) === lang) || a.name.localeCompare(b.name));
}
/** "Microsoft Denise Online (Natural) - French (France)" is Denise. */
export const shortName = (name) => name.replace(/^Microsoft /, "").replace(/ Online \(Natural\).*$| \(Natural\).*$| - .*$/i, "").replace(/ ?Multilingu(al|e)$/i, "").trim();

// The voice's rate goes from -5 to 5; the mood adds a little.
const TONE = { up: [1.06, 1.06], soft: [0.95, 0.94], even: [1, 1] };
export function utterances(told, voice, make = (t) => new SpeechSynthesisUtterance(t)) {
  return told.parts.map((p) => {
    const u = make(p.text), [pitch, rate] = TONE[p.mood] ?? TONE.even;
    Object.assign(u, { voice, lang: voice.lang, volume: told.volume / 100, pitch, rate: Math.round((1 + told.rate * 0.08) * rate * 100) / 100 });
    return u;
  });
}

async function say(api, told) {
  if (told.n <= heard) return;
  heard = told.n;
  const voice = (await browserVoices()).find((v) => v.name === told.voice);
  if (!voice || !(await api.post("/api/voice/claim", { n: told.n }).catch(() => null))?.go) return;
  let answered = false;
  const answer = async (ok) => {
    if (answered) return;
    answered = true;
    const r = await api.post("/api/voice/done", { n: told.n, ok }).catch(() => null);
    if (ok && r && !r.go) synth.cancel(); // too late: Windows has already said it
  };
  synth.cancel();
  kept = utterances(told, voice); // kept: a sentence forgotten by the page is cut short
  kept[0].onstart = () => answer(true);
  for (const u of kept) {
    u.onerror = () => answer(false);
    synth.speak(u);
  }
}

/** Follows the settings: called with each status. */
export function followVoice(api, status) {
  const want = !!synth && !status.readOnly && !!status.settings?.voice?.id?.startsWith(WEB);
  if (want === !!ear) return;
  if (!want) {
    ear.close();
    ear = null;
    return;
  }
  heard = 0;
  ear = new EventSource("/api/voice/live");
  ear.addEventListener("message", (e) => say(api, JSON.parse(e.data)).catch(() => {}));
  ear.addEventListener("open", () => (heard = 0)); // the engine has started again: its numbers too
}
