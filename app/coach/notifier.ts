// Sends an alert once: records it, and drops a small JSON file that the tray launcher shows as a Windows notification.
import { join } from "node:path";
import type { Repo } from "../db/repo.ts";
import type { Logger } from "../log.ts";
import type { Alert } from "./stoploss.ts";

let seq = 0;

export class Notifier {
  constructor(private runDir: string, private repo: Repo, private log: Logger) {}

  /**
   * False when this alert was already sent for this account. `sound`: a file in the data folder for the launcher
   * to play with it; it plays even with notifications off (then without the notification).
   */
  async send(accountId: string, a: Alert, enabled: boolean, sound: string | null = null): Promise<boolean> {
    if (this.repo.alertSent(accountId, a.key)) return false;
    this.repo.markAlert(accountId, a.key, new Date().toISOString(), a.title, a.body);
    if (!enabled && !sound) return true;
    await this.write(enabled ? { title: a.title, body: a.body, ...(sound ? { sound } : {}) } : { sound: sound! });
    return true;
  }

  /** A sound alone (the "Test" button of the settings). */
  async play(sound: string): Promise<void> {
    await this.write({ sound });
  }

  private async write(payload: Record<string, string>): Promise<void> {
    try {
      const dir = join(this.runDir, "notify");
      await Deno.mkdir(dir, { recursive: true });
      const name = `${Date.now()}-${seq++}`;
      await Deno.writeTextFile(join(dir, `${name}.tmp`), JSON.stringify(payload));
      await Deno.rename(join(dir, `${name}.tmp`), join(dir, `${name}.json`));
    } catch (e) {
      this.log.warn("notification not written", e);
    }
  }
}
