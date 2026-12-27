// Every raw SplatNet match is kept forever as gzip JSON, so any future analysis can be recomputed.
import { join } from "node:path";

async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

export class Archive {
  constructor(readonly root: string) {}

  private dir(accountId: string, key: string): string {
    return join(this.root, accountId, "vs", `${key.slice(0, 4)}-${key.slice(4, 6)}`);
  }

  private file(accountId: string, key: string): string {
    return join(this.dir(accountId, key), `${key}.json.gz`);
  }

  async has(accountId: string, key: string): Promise<boolean> {
    try {
      return (await Deno.stat(this.file(accountId, key))).isFile;
    } catch {
      return false;
    }
  }

  async write(accountId: string, key: string, raw: unknown): Promise<void> {
    await Deno.mkdir(this.dir(accountId, key), { recursive: true });
    const target = this.file(accountId, key);
    const tmp = `${target}.tmp`;
    await Deno.writeFile(tmp, await gzip(JSON.stringify(raw)));
    await Deno.rename(tmp, target);
  }

  async remove(accountId: string, key: string): Promise<void> {
    await Deno.remove(this.file(accountId, key)).catch((e) => {
      if (!(e instanceof Deno.errors.NotFound)) throw e;
    });
  }

  async read(accountId: string, key: string): Promise<unknown | null> {
    try {
      return JSON.parse(await gunzip(await Deno.readFile(this.file(accountId, key))));
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return null;
      throw e;
    }
  }

  async *keys(accountId: string): AsyncIterable<string> {
    const base = join(this.root, accountId, "vs");
    let months: string[] = [];
    try {
      for await (const e of Deno.readDir(base)) if (e.isDirectory) months.push(e.name);
    } catch {
      return;
    }
    months = months.sort();
    for (const m of months) {
      const names: string[] = [];
      for await (const e of Deno.readDir(join(base, m))) {
        if (e.isFile && e.name.endsWith(".json.gz")) names.push(e.name.slice(0, -".json.gz".length));
      }
      yield* names.sort();
    }
  }
}
