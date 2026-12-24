// The way in of SPLATS's assistant (1.9.2): everything in this folder is downloaded when the player turns it on, taken away
// when they uninstall it, and only loaded while it may be used. The app's own code is reached as "splats/...": the figures
// are those of the pages. See app/micro/brain.ts for what the two sides say to each other.
import type { Brain, Host } from "splats/micro/brain.ts";
import type { Heard } from "splats/micro/link.ts";
import type { Part } from "splats/coach/voice.ts";
import { Conversation, type Turn } from "./conversation.ts";
import { callings, isForIt } from "./ear.ts";
import { phrases } from "./phrases.ts";
import { AiFailure } from "./ai.ts";
import { list, wakeWords, ways } from "./understand.ts";

/** How long it listens without its name after an answer, and after a question of its own. */
const FOLLOW_MS = 7000, ASK_MS = 11_000;
/** The player's own language model may take a moment: past this, SPLATS says that it is looking. */
const PATIENT_MS = 1700;

export function create(host: Host): Brain {
  const talk = new Conversation(host), { app, link } = host;
  let names: string[] = [], given = "", dictating = false, dictatingUntil = 0;
  const voiceName = () => app.settings().micro.name;

  /** Says it, then listens for a while without asking for its name. */
  const speak = (t: Turn): void => {
    if (t.parts.length) host.say(t.parts, t.ask === "pauseOver" ? "win" : undefined);
    if (t.listen) link.open(ASK_MS);
    else if (t.after !== "hush" && t.after !== "sleep") link.open(FOLLOW_MS);
    if (t.after === "sleep") host.sleep(true);
  };
  talk.onTurn = speak;
  const patiently = async (t: Promise<Turn | null>): Promise<Turn | null> => {
    const timer = setTimeout(() => talk.thinking && host.say([{ text: talk.line("ai.wait"), mood: "even" }]), PATIENT_MS);
    return await t.finally(() => clearTimeout(timer));
  };

  const unnamed = (free?: string): string | undefined => {
    const n = free ? [...names].sort((a, b) => b.length - a.length).find((x) => free.startsWith(`${x} `)) : null;
    return n ? free!.slice(n.length + 1) : free;
  };
  const learn = () => {
    talk.prepare();
    names = wakeWords(talk.l, voiceName());
    const labels = talk.labels(), key = JSON.stringify([talk.lang, voiceName(), talk.mind.called, labels.length]), stops = list(talk.l.ask.hush).flatMap(ways);
    // After "search ...", "add a mark ...", anything may come; and the player's own language model is given what was really said.
    const more = { wake: names, stops, loose: ["go.search", "go.mark", "go.click"].flatMap((k) => list(talk.l.words?.[k] ?? "").flatMap(ways)), always: talk.ai.ready() };
    if (key === given) return more;
    given = key;
    return { ...more, phrases: phrases(talk.l, voiceName(), talk.mind.said, talk.mind.called, labels) };
  };
  // What the pages say is read once it is quiet; the list of the microphone is then given again with their words.
  const read = () => Deno.unrefTimer(setTimeout(() => void talk.tour().catch((e) => app.log.warn("micro: the pages could not be read", e)), 1500));
  read();
  talk.onLearned = () => void app.micro.apply().catch((e) => app.log.warn("micro: the longer list was not given", e));

  return {
    learn: () => {
      read();
      return learn();
    },
    async hear(heard: Heard) {
      if (!app.accountId || !names.length) return;
      // What was heard without the list begins with its name too.
      const h = { ...heard, free: unnamed(heard.free) };
      if (dictating && Date.now() < dictatingUntil) {
        const q = (h.free ?? h.text).trim();
        if (!q) return;
        dictating = false;
        return speak(await talk.search(h.text, h.free));
      }
      if (h.name && !h.text) return speak({ parts: [{ text: talk.line("yes"), mood: "up" }], ask: "yes", listen: true });
      let best: { c: ReturnType<typeof callings>[number]; score: number } | null = null;
      for (const c of callings(names, h)) {
        const score = c.rest ? talk.score(c.rest) : 0;
        if (!best || (c.first && !best.c.first) || (c.first === best.c.first && score > best.score)) best = { c, score };
      }
      if (!best) return;
      const { c, score } = best;
      if (h.talking) {
        // Over its own voice: "stop", or another question that says its name.
        if (talk.means(c.rest) === "hush") return host.stop();
        if (!c.named) return;
        host.stop();
      }
      if (!c.named) {
        // Without its name: only what answers it or follows from what it has just said. Heard less clearly ("et un rouleau"), it
        // must be understood whole: 23 minutes of ordinary talk hold nothing that is.
        if (c.conf < 0.65 && !(c.conf >= 0.5 && score >= 0.95 && c.rest.includes(" "))) return;
        const t = await patiently(talk.turn(c.rest, { named: false, free: h.free, sure: c.conf }));
        return t ? speak(t) : undefined;
      }
      const verdict = isForIt(c, score, talk.mind.opens(c.rest));
      if (verdict === "no") return;
      const t = await patiently(talk.turn(c.rest, { named: true, free: h.free, sure: c.conf }));
      if (t) speak(t);
    },
    async ask(text: string) {
      const t = await talk.turn(text.slice(0, 400), { typed: true, named: true });
      read(); // nothing to do, unless the language has changed or the pages were read hours ago
      return { parts: t?.parts ?? [], ask: t?.ask ?? null, page: t?.page ?? null, listen: !!t?.listen, next: t ? talk.offers(t) : [], done: !!t?.closed && t.parts.length < 2 && t.parts[0]?.mood !== "even" && /^(open$|do\.|go\.)/.test(t.ask ?? "") };
    },
    tell: (text, ai) => talk.outside(text.slice(0, 300), ai),
    async ai(what, body = {}) {
      if (what === "save") {
        const before = talk.ai.ready(), v = talk.ai.save(body);
        if (before !== talk.ai.ready()) void app.micro.apply().catch((e) => app.log.warn("micro: new orders not given", e));
        return v;
      }
      if (what === "models") return await talk.ai.models();
      if (what === "test") {
        const lang = new Intl.DisplayNames("en", { type: "language" }).of(app.settings().lang) ?? "English";
        try {
          return { text: await talk.ai.talk(`You are SPLATS, the assistant of a Splatoon 3 stats app. Answer in ${lang}, in one short and friendly sentence, without an emoji.`, [{ role: "user", content: "Say hello to the player, and that you are ready." }]), error: null };
        } catch (e) {
          if (e instanceof AiFailure) return { text: null, error: e.code };
          throw e;
        }
      }
      return talk.ai.view();
    },
    shown: (body) => talk.shown(body),
    dictate(on) {
      dictating = on;
      dictatingUntil = Date.now() + 15_000;
      if (on) link.open(12_000, true);
    },
    offerBreak(): Part[] {
      const p = talk.offerBreak();
      if (p.length) link.open(ASK_MS);
      return p;
    },
    coach: () => talk.afterMatch(),
    hushed: () => talk.hushed(),
    sessionOver: () => talk.sessionOver(),
    state: () => ({ heard: talk.heard, missed: talk.missed, pauseUntil: talk.pauseUntil, called: talk.l?.called ?? {}, asks: talk.examples() }),
    close: () => talk.close(),
  };
}
