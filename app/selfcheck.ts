// Packaging self-check: proves the Nintendo adapter and its deno.land / jsr dependencies are in the bundled cache.
// Run: runtime\deno.exe run --cached-only -A app\selfcheck.ts
const mod = await import("./collect/s3si_source.ts");
if (typeof mod.S3siSource !== "function" || typeof mod.startLogin !== "function") throw new Error("adapter incomplete");
console.log("selfcheck ok");
