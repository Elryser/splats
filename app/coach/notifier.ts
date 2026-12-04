// Sends an alert once: records it, and drops a small JSON file that the tray launcher shows as a Windows notification.
import { join } from "node:path";
import type { Repo } from "../db/repo.ts";
import type { Logger } from "../log.ts";
import type { Alert } from "./stoploss.ts";

let seq = 0;

export class Notifier {
  constructor(private runDir: string, private repo: Repo, private log: Logger) {}

  /** False when this alert was already sent for this account. */
  async send(accountId: string, a: Alert, enabled: boolean): Promise<boolean> {
    if (this.repo.alertSent(accountId, a.key)) return false;
    this.repo.markAlert(accountId, a.key, new Date().toISOString(), a.title, a.body);
    if (!enabled) return true;
    try {
      const dir = join(this.runDir, "notify");
      await Deno.mkdir(dir, { recursive: true });
      const name = `${Date.now()}-${seq++}`;
      await Deno.writeTextFile(join(dir, `${name}.tmp`), JSON.stringify({ title: a.title, body: a.body }));
      await Deno.rename(join(dir, `${name}.tmp`), join(dir, `${name}.json`));
    } catch (e) {
      this.log.warn("notification not written", e);
    }
    return true;
  }
}
