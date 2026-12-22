import { assertEquals } from "./_assert.ts";
// @ts-ignore: plain JS module of the page
import { outdated, versionIn } from "../app/ui/js/fresh.js";

Deno.test("1.7.1: a page knows the version it was made with, and when SPLATS has moved on", () => {
  assertEquals([versionIn("http://127.0.0.1:47321/v/1.7.1/js/fresh.js"), versionIn("file:///app/ui/js/fresh.js")], ["1.7.1", null]);
  assertEquals([outdated("1.7.2", "1.7.1"), outdated("1.7.1", "1.7.1"), outdated(undefined, "1.7.1"), outdated("1.7.2", null)], [true, false, false, false]);
});
