// Secrets at rest (1.9.3): the Nintendo sign-in and the keys and passwords of the settings are unreadable in SPLATS's
// files. The key that opens them is made by SPLATS.exe, kept in <data>\key.bin by Windows's own protection (DPAPI: only
// this Windows session on this PC opens it), and handed over when the engine starts. A copy of the folder, another PC or
// another session of Windows can do nothing with these files. A program that runs in the player's own session still
// could, by asking Windows the same thing: nothing kept on a PC is safe from that.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";

const MARK = "sealed:1:", IV = 12, TAG = 16;
/** Where SPLATS.exe puts the key, for the time the engine needs to read it. */
const ENV = "SPLATS_KEY";
/** The settings that hold a key, a password or a private address (keys of the "meta" table). */
export const SECRET_META = ["discord", "phone", "obs", "ai", "bot"];

export const isSealed = (text: string) => text.startsWith(MARK);

export class Vault {
  private constructor(private key: Uint8Array) {}

  static fromHex(hex: string): Vault | null {
    return /^[0-9a-f]{64}$/i.test(hex) ? new Vault(Buffer.from(hex, "hex")) : null;
  }

  /** The key given by SPLATS.exe; none in development. Read once: programs started later must not inherit it. */
  static fromEnv(): Vault | null {
    const hex = Deno.env.get(ENV);
    if (hex !== undefined) Deno.env.delete(ENV);
    return Vault.fromHex(hex ?? "");
  }

  /** `name`: what it is. A sealed text only opens under its own name. */
  seal(text: string, name: string): string {
    const iv = randomBytes(IV), c = createCipheriv("aes-256-gcm", this.key, iv).setAAD(Buffer.from(name));
    const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
    return MARK + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
  }

  /** Null when it is not a sealed text, was changed, or was sealed with another key. */
  open(sealed: string, name: string): string | null {
    if (!isSealed(sealed)) return null;
    const all = Buffer.from(sealed.slice(MARK.length), "base64");
    if (all.length < IV + TAG) return null;
    try {
      const d = createDecipheriv("aes-256-gcm", this.key, all.subarray(0, IV)).setAAD(Buffer.from(name)).setAuthTag(all.subarray(IV, IV + TAG));
      return Buffer.concat([d.update(all.subarray(IV + TAG)), d.final()]).toString("utf8");
    } catch {
      return null;
    }
  }
}
