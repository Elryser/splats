// SPLATS's assistant (1.9.1), downloaded only when the player asks for it, into <data>/micro. To write to it (1.9.2): what
// understands and answers (SPLATS-voix.zip, the folder voice/), from SPLATS's own release. To talk to it, also: the program
// that hears (SPLATS-micro.exe, same release); Vosk (the free recognizer, from its authors' release); and the language of the
// app (from Vosk's site). Each file must have the SHA-256 written here, or it is thrown away. "Uninstall" takes it all away.
import { join } from "node:path";
import { APP_VERSION, UPDATE_REPO, USER_AGENT } from "../config.ts";
import { type AppLang, type UiLang, uiLang } from "../lang.ts";
import type { Logger } from "../log.ts";
import { download, sha256, UpdateFailure } from "../update/updater.ts";
import { extractZip, ZipError } from "../update/zip.ts";
// Written by scripts/package.ts; null outside the packaged app.
import PROGRAM from "./program.json" with { type: "json" };

type Sealed = { sha256: string; size: number };
/** SPLATS's own two files, of this very version. */
export type Program = Sealed & { voice: Sealed };
type Item = { id: string; url: string; size: number; sha256: string; /** Once unpacked. */ disk: number };
const model = (id: string, size: number, sha256: string, disk: number): Item => ({ id, url: `https://alphacephei.com/vosk/models/vosk-model-small-${id}.zip`, size, sha256, disk });
const CN = model("cn-0.22", 43_898_754, "3af8b0e7e0f835ae9d414ce5df580237a3cfb08d586c9fbbb0f7ff29ad5b14ba", 68_292_271);
export const MODELS: Record<UiLang, Item> = {
  fr: model("fr-0.22", 42_233_323, "cabf6180e177eb9b3a9a9d43a437bd5e549f3a7d09525e5d69a3fed787be12ad", 68_483_807),
  en: model("en-us-0.15", 41_205_931, "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498", 70_898_967),
  de: model("de-0.15", 46_499_967, "b7e53c90b1f0a38456f4cd62b366ecd58803cd97cd42b06438e2c131713d5e43", 95_621_761),
  es: model("es-0.42", 39_817_833, "09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f", 60_286_598),
  it: model("it-0.22", 49_665_141, "9ec65e75861d1c6c2e457cccd932705340dcdf233f5b239f00733b4de0bf3267", 91_299_150),
  nl: model("nl-0.22", 40_441_176, "039811c3b829de64e4f123a9f684a53784005b212a346ac0b899dc7efce2ed0a", 68_738_604),
  ja: model("ja-0.22", 49_704_573, "efa092d280153a77615e9e0c7d7283e93e600de3d19d3bec686c57ef19d52eac", 98_852_853),
  ko: model("ko-0.22", 86_914_329, "eea36124087fed26c59996a4761519458e3bd185e8ea9d9865ad8760c4a1d989", 264_364_726),
  ru: model("ru-0.22", 46_236_750, "961d5ff98a17f4aa6de69864d0aa71fa5bac682301d2b5d17a3f24c5c99a46d4", 91_289_240),
  "zh-CN": CN,
  "zh-TW": CN,
};
export const VOSK: Item = {
  id: "0.3.45", url: "https://github.com/alphacep/vosk-api/releases/download/v0.3.45/vosk-win64-0.3.45.zip", size: 14_882_445,
  sha256: "f1dcc9cca460630f81ea8f71794f69c80bed6556d2a4e6237b5785e1d2dff34b", disk: 54_040_350,
};
const EXE = "SPLATS-micro.exe", VOICE = "SPLATS-voix.zip";
/** Once unpacked. */
const VOICE_DISK = 1_600_000;

export type PackError = "download" | "bad_hash" | "not_writable";
/** To write to SPLATS, or to talk to it as well. */
export type Level = "text" | "voice";
type Have = { program?: string; voice?: string; vosk?: string; model?: string };
export type PackState = {
  /** What understands and answers is there, whatever its version. */
  brain: boolean;
  /** The language it knows, null when nothing is installed. */
  model: string | null;
  /** Everything is there for this language of the app and this version of SPLATS. */
  ready: boolean;
  /** Only SPLATS's own files are from an older version: they are brought up to date by themselves, once it is turned on. */
  old: boolean;
  /** 0 to 1 while downloading. */
  progress: number | null;
  error: PackError | null;
};
const ends = async (what: () => Promise<unknown>) => {
  // The program has just been stopped: Windows may hold its files for a moment.
  for (let i = 0;; i++) {
    try {
      return await what();
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return;
      if (i >= 40) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
};

export class Pack {
  private have: Have = {};
  private busy: Promise<boolean> | null = null;
  private progress: number | null = null;
  private error: PackError | null = null;
  constructor(readonly dir: string, private log: Logger, private get: typeof fetch = fetch, readonly program: Program | null = PROGRAM) {
    try {
      this.have = JSON.parse(Deno.readTextFileSync(join(dir, "pack.json")));
    } catch { /* not installed */ }
  }

  /** Where SPLATS's own files come from. The build tries them before their release exists, from a folder: their SHA-256 decides anyway. */
  private from(file: string): string {
    let base: string | undefined;
    try {
      base = Deno.env.get("SPLATS_MICRO");
    } catch { /* not allowed to look: the release */ }
    return `${base || `https://github.com/${UPDATE_REPO}/releases/download/v${APP_VERSION}`}/${file}`;
  }
  /** Whether this copy of SPLATS can listen at all (the packaged app). */
  available = () => !!this.program;
  static id = (lang: AppLang) => MODELS[uiLang(lang)].id;
  private missing(lang: AppLang): { kind: keyof Have; item: Item }[] {
    const m = MODELS[uiLang(lang)], p = this.program;
    return [
      ...(p && this.have.program !== p.sha256 ? [{ kind: "program" as const, item: { id: p.sha256, url: this.from(EXE), sha256: p.sha256, size: p.size, disk: p.size } }] : []),
      ...(p && this.have.voice !== p.voice.sha256 ? [{ kind: "voice" as const, item: { id: p.voice.sha256, url: this.from(VOICE), ...p.voice, disk: VOICE_DISK } }] : []),
      ...(this.have.vosk !== VOSK.id ? [{ kind: "vosk" as const, item: VOSK }] : []),
      ...(this.have.model !== m.id ? [{ kind: "model" as const, item: m }] : []),
    ];
  }
  /** Megabytes to download, and what each level takes once installed. */
  sizes(lang: AppLang): { download: number; disk: number; text: number } {
    const mb = (n: number) => Math.round(n / 1e6);
    return { download: Math.max(1, mb(this.missing(lang).reduce((a, x) => a + x.item.size, 0))), disk: mb(VOSK.disk + MODELS[uiLang(lang)].disk + (this.program ? this.program.size + VOICE_DISK : 0)), text: Math.max(1, mb(VOICE_DISK)) };
  }
  state(lang: AppLang): PackState {
    const there = this.available() && !!this.have.model, l = this.missing(lang);
    return { brain: this.available() && !!this.have.voice, model: this.have.model ?? null, ready: there && !l.length, old: there && l.length > 0 && l.every((x) => x.kind === "program" || x.kind === "voice"), progress: this.progress, error: this.error };
  }

  /** The folder of what understands and answers; a name of its own for each version, so that none is mistaken for another. */
  get voiceDir(): string {
    return join(this.dir, `voix-${(this.have.voice ?? "").slice(0, 12)}`);
  }

  /** The files of the assistant are those of this version of SPLATS. */
  current = () => !!this.program && this.have.voice === this.program.voice.sha256;
  /** Downloads what is missing for a language. `free` stops the program, whose files are about to be replaced. */
  install(lang: AppLang, free: () => Promise<void>, level: Level = "voice"): Promise<boolean> {
    return this.busy ??= this.fetchAll(lang, free, level).finally(() => (this.busy = null));
  }
  private async fetchAll(lang: AppLang, free: () => Promise<void>, level: Level): Promise<boolean> {
    const list = this.missing(lang).filter((x) => level === "voice" || x.kind === "voice"), total = list.reduce((a, x) => a + x.item.size, 0);
    if (!this.available() || !list.length) return this.available();
    this.progress = 0;
    this.error = null;
    try {
      let before = 0;
      for (const { kind, item } of list) {
        const bytes = await download(this.get, item.url, USER_AGENT, item.size, (x) => (this.progress = (before + x * item.size) / total));
        if (await sha256(bytes) !== item.sha256) throw new UpdateFailure("bad_hash", item.url);
        before += item.size;
        await free();
        await Deno.mkdir(this.dir, { recursive: true });
        if (kind === "program") {
          await ends(() => Deno.remove(join(this.dir, EXE)));
          await Deno.writeFile(join(this.dir, EXE), bytes);
        } else if (kind === "voice") {
          for await (const e of Deno.readDir(this.dir)) if (e.name.startsWith("voix-")) await ends(() => Deno.remove(join(this.dir, e.name), { recursive: true }));
          await extractZip(bytes, join(this.dir, `voix-${item.id.slice(0, 12)}`));
        } else if (kind === "vosk") {
          for (const f of ["libvosk.dll", "libstdc++-6.dll", "libgcc_s_seh-1.dll", "libwinpthread-1.dll"]) await ends(() => Deno.remove(join(this.dir, f)));
          await extractZip(bytes, this.dir, (p) => /^[^/]+\.dll$/.test(p));
        } else {
          await ends(() => Deno.remove(join(this.dir, item.id), { recursive: true }));
          await extractZip(bytes, join(this.dir, item.id));
          const old = this.have.model;
          if (old && old !== item.id) await ends(() => Deno.remove(join(this.dir, old), { recursive: true }));
        }
        this.have = { ...this.have, [kind]: item.id };
        await Deno.writeTextFile(join(this.dir, "pack.json"), JSON.stringify(this.have));
      }
      this.log.info(`micro: installed (${Object.values(this.have).map((x) => x!.slice(0, 12)).join(", ")})`);
      return true;
    } catch (e) {
      this.error = e instanceof UpdateFailure ? (e.code === "bad_hash" ? "bad_hash" : "download") : e instanceof ZipError ? "bad_hash" : "not_writable";
      this.log.warn("micro: not installed", e);
      return false;
    } finally {
      this.progress = null;
    }
  }

  /** Takes away what is only needed to listen: the assistant stays, to be written to. */
  async removeVoice(free: () => Promise<void>): Promise<void> {
    await this.busy?.catch(() => {});
    await free();
    const { voice } = this.have;
    this.have = voice ? { voice } : {};
    this.error = null;
    const kept = voice ? `voix-${voice.slice(0, 12)}` : "";
    try {
      for await (const e of Deno.readDir(this.dir)) if (e.name !== kept) await ends(() => Deno.remove(join(this.dir, e.name), { recursive: true }));
      await Deno.writeTextFile(join(this.dir, "pack.json"), JSON.stringify(this.have));
    } catch (e) {
      if (!(e instanceof Deno.errors.NotFound)) throw e;
    }
  }
  /** Takes everything away. */
  async remove(free: () => Promise<void>): Promise<void> {
    await this.busy?.catch(() => {});
    await free();
    this.have = {};
    this.error = null;
    await ends(() => Deno.remove(this.dir, { recursive: true }));
  }
}
