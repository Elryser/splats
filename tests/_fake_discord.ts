// The pretend Discord of the demo behind a real address (1.9.3): requests by HTTP, the line by WebSocket, as Discord's.
import { FakeDiscord } from "../app/demo/discord.ts";

export function serveDiscord(d = new FakeDiscord(), o: { beat?: number } = {}) {
  const heard: { op: number; d: unknown }[] = [], sockets = new Set<WebSocket>();
  let seq = 0, resumes = true;
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    if (req.headers.get("upgrade") !== "websocket") {
      return await d.send(req.url, { method: req.method, headers: req.headers, body: req.method === "GET" ? undefined : req.headers.get("content-type")?.startsWith("multipart") ? await req.formData() : await req.text() });
    }
    if (url.searchParams.get("v") !== "10") return new Response(null, { status: 400 });
    const { socket, response } = Deno.upgradeWebSocket(req), send = (op: number, x: unknown = null, t: string | null = null) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ op, d: x, s: t ? ++seq : null, t }));
    socket.onopen = () => (sockets.add(socket), send(10, { heartbeat_interval: o.beat ?? 60_000 }));
    socket.onclose = () => sockets.delete(socket);
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      heard.push(m);
      if (m.op === 1) send(11);
      if (m.op === 2) {
        if (m.d.token !== d.token) return socket.close(4004);
        if (m.d.intents & 2 && !(d.flags & (1 << 15))) return socket.close(4014);
        d.line = (t, x) => void send(0, x, t);
        send(0, { session_id: "s1", resume_gateway_url: `ws://127.0.0.1:${port}`, guilds: [{ id: d.server, unavailable: true }], user: { id: d.me } }, "READY");
        send(0, d.guild(), "GUILD_CREATE");
      }
      if (m.op === 6) {
        if (!resumes) return void send(9, false);
        d.line = (t, x) => void send(0, x, t);
        send(0, {}, "RESUMED");
      }
    };
    return response;
  });
  const port = (server.addr as Deno.NetAddr).port;
  return {
    d, heard, port, api: `http://127.0.0.1:${port}/api/v10`, gateway: `ws://127.0.0.1:${port}`,
    ops: () => heard.map((m) => m.op),
    drop: (code = 4000) => [...sockets].forEach((s) => s.close(code)),
    tell: (op: number, x: unknown = null) => [...sockets].forEach((s) => s.send(JSON.stringify({ op, d: x, s: null, t: null }))),
    forgetSession: () => (resumes = false),
    close: async () => {
      for (const s of sockets) s.close();
      await server.shutdown();
    },
  };
}
