// la démo avec l'assistant installé : serve.ts PORT DOSSIER [langue]
import { createApp } from "/home/claude/splats/app/app.ts";
import { startServer } from "/home/claude/splats/app/server/server.ts";
import { MODELS, Pack, VOSK } from "/home/claude/splats/app/micro/pack.ts";
import { uiLang } from "/home/claude/splats/app/lang.ts";
const [port, dir, lang = "fr-FR"] = Deno.args, app = await createApp({ dataDir: dir, demo: true });
const O = JSON.parse(Deno.readTextFileSync("/home/claude/scratch/voix/names.json")), lex = app.repo.lexicon.bind(app.repo); app.repo.lexicon = () => { const l = lex(); for (const [k, v] of Object.entries(O)) l.names.set(k, v as string); return l; };
const level = Deno.env.get("LEVEL") ?? "voice", pack = new Pack(`${dir}/micro`, app.log, fetch, { sha256: "x", size: 900_000, voice: { sha256: "y", size: 300_000 } }) as unknown as Record<string, unknown>;
pack.have = level === "none" ? {} : { voice: "y", ...(level === "voice" ? { program: "x", vosk: VOSK.id, model: MODELS[uiLang(lang as never)].id } : {}) };
Object.defineProperty(pack, "voiceDir", { get: () => "/home/claude/splats/voice" });
(app.micro as unknown as Record<string, unknown>).pack = pack;
await app.saveSettings({ lang: lang as never, micro: { ...app.settings().micro, on: level === "voice", text: level !== "none" } });
await app.micro.apply();
const s = await startServer({ app, basePort: Number(port) }); console.log("port", s.port);
