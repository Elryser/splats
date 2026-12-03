const SECRET_KEYS = "sessionToken|gToken|bulletToken|idToken|accessToken|session_token_code|token";

/** Removes anything that looks like a Nintendo/nxapi credential from a string. */
export function redact(text: string): string {
  return text
    .replace(new RegExp(`("(?:${SECRET_KEYS})"\\s*:\\s*)"[^"]*"`, "gi"), '$1"[REDACTED]"')
    .replace(new RegExp(`\\b(${SECRET_KEYS})=([^&\\s"']+)`, "gi"), "$1=[REDACTED]")
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]");
}

export type Logger = {
  debug(msg: string, extra?: unknown): void;
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
  flush(): Promise<void>;
  file: string;
};

export function createLogger(dir: string, opts: { maxBytes?: number; maxFiles?: number; echo?: boolean } = {}): Logger {
  const maxBytes = opts.maxBytes ?? 2 * 1024 * 1024;
  const maxFiles = opts.maxFiles ?? 5;
  Deno.mkdirSync(dir, { recursive: true });
  const sep = dir.includes("\\") ? "\\" : "/";
  const file = `${dir}${sep}engine.log`;
  const rotated = (i: number) => `${dir}${sep}engine.${i}.log`;

  function rotate() {
    let size = 0;
    try {
      size = Deno.statSync(file).size;
    } catch {
      return;
    }
    if (size < maxBytes) return;
    for (let i = maxFiles - 1; i >= 1; i--) {
      const from = i === 1 ? file : rotated(i - 1);
      try {
        Deno.renameSync(from, rotated(i));
      } catch { /* missing file */ }
    }
  }

  function write(level: string, msg: string, extra?: unknown) {
    let line = `${new Date().toISOString()} ${level} ${msg}`;
    if (extra !== undefined) {
      try {
        line += " " + (extra instanceof Error ? `${extra.name}: ${extra.message}` : JSON.stringify(extra));
      } catch {
        line += " [unserializable]";
      }
    }
    line = redact(line) + "\n";
    rotate();
    Deno.writeTextFileSync(file, line, { append: true });
    if (opts.echo) console.error(line.trimEnd());
  }

  return {
    debug: (m, e) => write("DEBUG", m, e),
    info: (m, e) => write("INFO", m, e),
    warn: (m, e) => write("WARN", m, e),
    error: (m, e) => write("ERROR", m, e),
    flush: () => Promise.resolve(),
    file,
  };
}

/** Logger that keeps lines in memory; used by tests. */
export function memoryLogger(): Logger & { lines: string[] } {
  const lines: string[] = [];
  const w = (lvl: string) => (m: string, e?: unknown) =>
    lines.push(redact(`${lvl} ${m}${e === undefined ? "" : " " + (e instanceof Error ? e.message : JSON.stringify(e))}`));
  return { lines, debug: w("DEBUG"), info: w("INFO"), warn: w("WARN"), error: w("ERROR"), flush: () => Promise.resolve(), file: "" };
}
