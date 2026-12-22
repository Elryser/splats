// A small OBS for the tests: the obs-websocket 5 greeting (password included), the requests given by the test, and
// events sent by hand.
import { obsAuth } from "../app/studio/obs_ws.ts";

type Answer = Record<string, unknown> | { error: number; comment?: string };
export type Handler = (type: string, data: Record<string, unknown>) => Answer | undefined;

export function fakeObs(o: { password?: string; on?: Handler } = {}) {
  const calls: { type: string; data: Record<string, unknown> }[] = [], sockets = new Set<WebSocket>();
  const auth = o.password ? { challenge: "Y2hhbGxlbmdl", salt: "c2FsdA==" } : undefined;
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, (req) => {
    const { socket, response } = Deno.upgradeWebSocket(req);
    socket.onopen = () => socket.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: "5.3.3", rpcVersion: 1, ...(auth ? { authentication: auth } : {}) } }));
    socket.onmessage = async (e) => {
      const { op, d } = JSON.parse(e.data);
      if (op === 1) {
        if (auth && d.authentication !== await obsAuth(o.password!, auth.salt, auth.challenge)) return socket.close(4009, "Authentication failed.");
        sockets.add(socket);
        socket.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
      }
      if (op !== 6) return;
      calls.push({ type: d.requestType, data: d.requestData ?? {} });
      const a = o.on?.(d.requestType, d.requestData ?? {}) ?? (d.requestType === "GetVersion" ? { obsVersion: "30.0.2" } : {});
      const bad = "error" in a ? a as { error: number; comment?: string } : null;
      socket.send(JSON.stringify({ op: 7, d: {
        requestType: d.requestType, requestId: d.requestId,
        requestStatus: bad ? { result: false, code: bad.error, comment: bad.comment ?? "" } : { result: true, code: 100 }, responseData: bad ? undefined : a,
      } }));
    };
    socket.onclose = () => sockets.delete(socket);
    return response;
  });
  return {
    port: (server.addr as Deno.NetAddr).port,
    calls,
    named: (type: string) => calls.filter((c) => c.type === type).map((c) => c.data),
    event: (eventType: string, eventData: Record<string, unknown> = {}) => {
      for (const s of sockets) s.send(JSON.stringify({ op: 5, d: { eventType, eventIntent: 64, eventData } }));
    },
    drop: () => {
      for (const s of sockets) s.close();
    },
    stop: async () => {
      for (const s of sockets) s.close();
      await server.shutdown();
    },
  };
}

export const until = async (ok: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("waited too long");
    await new Promise((r) => setTimeout(r, 10));
  }
};
