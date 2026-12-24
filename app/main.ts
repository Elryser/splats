// SPLATS engine entry point. Started hidden by SPLATS.exe; usable directly for development:
//   deno run -A app/main.ts --demo --data ./.demo-data --open
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { Vault } from "./vault.ts";
import { startServer } from "./server/server.ts";
import { EXIT_UPDATE } from "./update/updater.ts";

function arg(name: string): string | undefined {
  const i = Deno.args.indexOf(`--${name}`);
  return i >= 0 ? Deno.args[i + 1] : undefined;
}
const flag = (name: string) => Deno.args.includes(`--${name}`);

// Self-update only from the packaged app folder (SPLATS.exe next to runtime\deno.exe), never from a checkout.
const root = fileURLToPath(new URL("..", import.meta.url));
const packaged = Deno.build.os === "windows" && existsSync(join(root, "SPLATS.exe")) && existsSync(join(root, "runtime", "deno.exe"));
const app = await createApp({ dataDir: arg("data"), demo: flag("demo"), installDir: packaged ? root : null, vault: Vault.fromEnv() });
const portArg = Number(arg("port"));
const server = await startServer({ app, basePort: Number.isFinite(portArg) && portArg > 0 ? portArg : undefined });
app.log.info(`SPLATS ${app.version} listening on 127.0.0.1:${server.port}${app.demo ? " (demo)" : ""}`);
console.log(`SPLATS ${app.version} → http://127.0.0.1:${server.port}/`);

app.exitForUpdate = async () => {
  app.log.info(`restarting to install ${app.updater.status().latest?.version}`);
  await server.close().catch(() => {});
  app.close();
  await app.log.flush().catch(() => {});
  Deno.exit(EXIT_UPDATE); // SPLATS.exe swaps the staged files in, then starts the new version
};

if (flag("open")) {
  const loggedIn = await app.isLoggedIn();
  const url = `http://127.0.0.1:${server.port}/#/${loggedIn ? "home" : "welcome"}`;
  if (Deno.build.os === "windows") {
    try {
      await new Deno.Command("explorer.exe", { args: [url] }).spawn().status;
    } catch (e) {
      app.log.warn("could not open the browser", e);
    }
  }
}

for (const sig of (Deno.build.os === "windows" ? ["SIGINT", "SIGBREAK"] : ["SIGINT", "SIGTERM"]) as Deno.Signal[]) {
  try {
    Deno.addSignalListener(sig, async () => {
      app.log.info(`stopping on ${sig}`);
      await server.close();
      app.close();
      Deno.exit(0);
    });
  } catch { /* signal not supported */ }
}
