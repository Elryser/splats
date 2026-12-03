import { assertEquals } from "./_assert.ts";
import { classify } from "../app/collect/classify.ts";
import { SourceError } from "../app/collect/source.ts";

const fakeApiError = (status: number) => Object.assign(new Error("Splatnet3 request failed"), { response: { status } });

Deno.test("offline errors are network errors even when the URL mentions nxapi", () => {
  assertEquals(classify(new TypeError("error sending request for url (https://nxapi-znca-api.fancy.org.uk/api/znca/f): dns error")).kind, "network");
  assertEquals(classify(new Error("Request timed out while fetching token")).kind, "network");
});
Deno.test("rejected credentials are auth errors", () => {
  assertEquals(classify(fakeApiError(401)).kind, "auth");
  assertEquals(classify(fakeApiError(406)).kind, "auth");
  assertEquals(classify(new Error("Bullet token request failed (HTTP 401).")).kind, "auth");
  assertEquals(classify(new SourceError("auth", "Nintendo login required")).kind, "auth");
});
Deno.test("other SplatNet failures are upstream", () => {
  assertEquals(classify(fakeApiError(500)).kind, "upstream");
  assertEquals(classify(new Error("something odd")).kind, "upstream");
});
