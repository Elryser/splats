// The engine only answers the player's own browser: no other site can read or drive it.
export function checkRequest(req: Request, port: number): Response | null {
  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (!allowedHosts.includes(host)) return forbidden("host");
  if (req.method !== "GET" && req.method !== "HEAD") {
    const origin = req.headers.get("origin");
    if (origin !== null && !allowedHosts.map((h) => `http://${h}`).includes(origin)) return forbidden("origin");
    if (req.headers.get("x-splats") !== "1") return forbidden("header");
  }
  return null;
}

function forbidden(reason: string): Response {
  return new Response(JSON.stringify({ error: "forbidden", reason }), {
    status: 403,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
