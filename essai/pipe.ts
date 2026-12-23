const how = Deno.args[0], P = "\\\\?\\pipe\\discord-ipc-0", Q = "\\\\.\\pipe\\discord-ipc-0";
const enc = new TextEncoder(), dec = new TextDecoder();
try {
  if (how === "net") {
    const net = await import("node:net");
    await new Promise<void>((ok, no) => {
      const s = net.connect(P, () => { s.write("hello from net"); });
      s.on("data", (d: Uint8Array) => { console.log("net got", dec.decode(d)); s.destroy(); ok(); });
      s.on("error", no);
      setTimeout(() => no(new Error("timeout")), 5000);
    });
  } else {
    const f = await Deno.open(how === "open" ? P : Q, { read: true, write: true });
    await f.write(enc.encode("hello from " + how));
    const b = new Uint8Array(100), n = await f.read(b);
    console.log(how, "got", dec.decode(b.subarray(0, n ?? 0)));
    f.close();
  }
} catch (e) { console.log(how, "failed:", String(e)); }
Deno.exit(0);
