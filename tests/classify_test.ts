import { assertEquals } from "./_assert.ts";
import { causeOf, classify } from "../app/collect/classify.ts";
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

Deno.test("nxapi or Nintendo out of order: the sign-in is not to blame, and signing in again would change nothing", () => {
  const cause = (m: string) => {
    const e = classify(new Error(m));
    return [e.kind, causeOf(e)];
  };
  assertEquals(cause("nxapi f failed (HTTP 502). Check https://nxapi-status.fancy.org.uk/ and retry later."), ["busy", "nxapi"]);
  assertEquals(cause("nxapi client authentication failed (HTTP 503)."), ["busy", "nxapi"]);
  assertEquals(cause("nxapi f failed (HTTP 406). nxapi does not accept Nintendo Switch app 3.2.0; update s3si.ts once nxapi supports a different app version."), ["busy", "nxapi"]);
  assertEquals(cause("nxapi decrypt-response failed (HTTP 429). Rate limited by nxapi; wait before retrying."), ["busy", "wait"]);
  assertEquals(cause("nxapi returned invalid encrypted request data."), ["busy", "nxapi"]);
  assertEquals(cause("Nintendo Account token exchange failed (HTTP 503)."), ["busy", "nintendo"]);
  assertEquals(cause("Nintendo Account/Login failed (HTTP 500)."), ["busy", "nintendo"]);
  assertEquals(cause("Nintendo Account user lookup returned invalid JSON."), ["busy", "nintendo"]);
  // The session is over, or was taken back: only signing in helps.
  assertEquals(cause("Nintendo Account token exchange failed (HTTP 400)."), ["auth", "signed_out"]);
  assertEquals(cause("Nintendo Account/Login rejected authentication."), ["auth", "signed_out"]);
  assertEquals(cause("nxapi authentication cancelled. No login data was sent."), ["auth", "signed_out"]);
});
Deno.test("Nintendo's own code says why it turned an account down (1.9.9)", () => {
  const cause = (code: number) => {
    const e = classify(new Error(`Nintendo Account/Login rejected authentication (${code}).`));
    return [e.kind, causeOf(e)];
  };
  assertEquals(cause(9407), ["auth", "not_linked"]);
  assertEquals(cause(9450), ["auth", "membership"]);
  assertEquals([9403, 9404].map(cause), [["auth", "signed_out"], ["auth", "signed_out"]]);
  // A maintenance answers the same way as a refusal: nobody has to sign in again for it.
  for (const code of [9437, 9499, 9500, 9501, 9511, 9599]) assertEquals(cause(code), ["busy", "nintendo"], String(code));
  assertEquals(cause(9427), ["upstream", "changed"], "the app version announced is too old");
});
Deno.test("SplatNet's own refusals: a maintenance, an account that never played online, or a new SplatNet", () => {
  const cause = (status: number) => causeOf(classify(fakeApiError(status)));
  assertEquals([500, 502, 503, 429].map(cause), ["nintendo", "nintendo", "nintendo", "nintendo"]);
  assertEquals(cause(204), "unplayed");
  assertEquals([400, 404].map(cause), ["changed", "changed"]);
  assertEquals(cause(401), "signed_out");
  assertEquals(causeOf(classify(new TypeError("error sending request"))), "network");
  assertEquals([causeOf(new SourceError("unknown", "x")), causeOf(new Error("x"))], ["unknown", "unknown"]);
});
