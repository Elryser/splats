// The Nintendo sign-in of an account (accounts/<id>/s3si-state.json), sealed since 1.9.3 (vault.ts). Same contract as
// s3si.ts's FileStateBackend, whose types are not imported: its modules only exist in the packaged app.
import { join } from "node:path";
import type { Vault } from "../vault.ts";

const NAME = "nintendo";
export const STATE_FILE = "s3si-state.json";

/** Sealed with another key, or without one at hand: never to be mistaken for a missing file, which is replaced. */
export class SealedElsewhere extends Error {}

export class StateFile {
  constructor(private path: string, private vault: Vault | null) {}

  // deno-lint-ignore no-explicit-any
  async read(): Promise<any> {
    const x = JSON.parse(await Deno.readTextFile(this.path));
    if (typeof x?.sealed !== "string") return x;
    const text = this.vault?.open(x.sealed, NAME) ?? null;
    if (text === null) throw new SealedElsewhere("this sign-in was sealed on another PC or in another session of Windows");
    return JSON.parse(text);
  }

  async write(state: unknown): Promise<void> {
    const text = JSON.stringify(state, undefined, 2), swap = `${this.path}.swap`;
    await Deno.writeTextFile(swap, this.vault ? JSON.stringify({ sealed: this.vault.seal(text, NAME) }) : text, { mode: 0o600 });
    await Deno.rename(swap, this.path);
  }
}

export async function isLoggedIn(path: string, vault: Vault | null): Promise<boolean> {
  try {
    const token = (await new StateFile(path, vault).read())?.loginState?.sessionToken;
    return typeof token === "string" && token !== "null";
  } catch {
    return false;
  }
}

/** Seals the sign-ins still in plain text (before 1.9.3). How many; one that fails stays as it is. */
export async function sealStates(accounts: string, vault: Vault | null): Promise<number> {
  if (!vault) return 0;
  let n = 0;
  for await (const e of Deno.readDir(accounts)) {
    if (!e.isDirectory) continue;
    const path = join(accounts, e.name, STATE_FILE);
    await Deno.remove(`${path}.swap`).catch(() => {}); // a write cut short: the file itself is whole
    try {
      const x = JSON.parse(await Deno.readTextFile(path));
      if (!x || typeof x !== "object" || typeof x.sealed === "string") continue;
      await new StateFile(path, vault).write(x);
      n++;
    } catch { /* none, or unreadable */ }
  }
  return n;
}
