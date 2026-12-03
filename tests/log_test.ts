import { assertEquals, assertStringIncludes } from "./_assert.ts";
import { createLogger, redact } from "../app/log.ts";

Deno.test("redact removes token-like values", () => {
  const s = redact(
    '{"sessionToken":"eyJhbGciOiJIUzI1NiJ9.abc.def","gToken":"xyz123","bulletToken":"Zm9v"} Bearer eyJ0eXAi.aaa.bbb',
  );
  assertEquals(s.includes("eyJ"), false);
  assertEquals(s.includes("xyz123"), false);
  assertEquals(s.includes("Zm9v"), false);
  assertStringIncludes(s, "[REDACTED]");
});

Deno.test("redact handles key=value and session_token_code in URLs", () => {
  const s = redact("npf71b963c1b7b6d119://auth#session_token_code=abc.def.ghi&state=x token=secret42");
  assertEquals(s.includes("abc.def.ghi"), false);
  assertEquals(s.includes("secret42"), false);
});

Deno.test("logger writes redacted lines and rotates", async () => {
  const dir = await Deno.makeTempDir();
  const log = createLogger(dir, { maxBytes: 200, maxFiles: 3 });
  for (let i = 0; i < 20; i++) log.info(`line ${i}`, { gToken: "leak" + i });
  await log.flush();
  const files = [...Deno.readDirSync(dir)].map((e) => e.name).sort();
  assertEquals(files.length <= 3, true);
  const text = files.map((f) => Deno.readTextFileSync(`${dir}/${f}`)).join("");
  assertEquals(text.includes("leak"), false);
  assertStringIncludes(text, "line 19");
});
