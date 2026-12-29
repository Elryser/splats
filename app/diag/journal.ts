// What the reading of a stream or of the game in OBS saw, second after second (1.9.8), for the support zip: when "the score was not ticked" or "it said the wrong mode", this says what the picture
// gave. Numbers and names of the game only: no player, no team, no title of a window. A small file that never grows.
import { join } from "node:path";

const FULL = 160_000, KEPT = 80_000, LINE = 400, LINES = 200;

export class Journal {
  readonly file: string;
  private work: Promise<unknown> = Promise.resolve();
  constructor(dir: string) {
    this.file = join(dir, "watch.log");
  }
  /** One thing that was seen. @param from "stream" or "obs" */
  note(from: string, what: string, v: Record<string, unknown> = {}) {
    return this.add([`${from} ${what} ${JSON.stringify(v)}`]);
  }
  add(lines: string[]) {
    const at = new Date().toISOString(), text = lines.slice(0, LINES).map((l) => `${at} ${String(l).replace(/[\r\n]+/g, " ").slice(0, LINE)}\n`).join("");
    if (!text) return this.work;
    return this.work = this.work.then(async () => {
      const size = await Deno.stat(this.file).then((s) => s.size, () => 0);
      if (size > FULL) {
        const last = new TextDecoder().decode((await Deno.readFile(this.file)).slice(-KEPT));
        await Deno.writeTextFile(this.file, last.slice(last.indexOf("\n") + 1));
      }
      await Deno.writeTextFile(this.file, text, { append: true });
    }).catch(() => {});
  }
  /** Everything asked for so far is written. */
  flush = () => this.work;
}
