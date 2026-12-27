// Small pictures of a recording (1.9.5): what is under the pointer on the line, and one per moment in the list. They are taken by a
// second player nobody sees, one at a time, kept while the page is open and never written on the disk.

/** A splat is easier to recognise a little before it. */
const W = 208, H = 117;

export function createThumbs() {
  let v = null, src = null, open = null, busy = false, wanted = null, over = false;
  const queue = [], kept = new Map();

  const close = () => {
    if (v) {
      v.removeAttribute("src");
      v.load();
    }
    v = open = src = null;
  };
  const ready = (from) => {
    if (open && src === from) return open;
    close();
    src = from;
    v = document.createElement("video");
    Object.assign(v, { muted: true, preload: "auto", playsInline: true, src });
    open = new Promise((ok) => {
      v.addEventListener("loadeddata", () => ok(true), { once: true });
      v.addEventListener("error", () => ok(false), { once: true });
    });
    return open;
  };
  const take = async (from, sec) => {
    const key = `${from}|${Math.round(sec * 2)}`;
    if (kept.has(key)) return kept.get(key);
    if (!await ready(from) || !v) return null;
    const to = Math.min(Math.max(0, sec), Math.max(0, v.duration - 0.1));
    if (Math.abs(v.currentTime - to) > 0.01) {
      const done = new Promise((ok) => {
        const end = (e) => {
          clearTimeout(timer);
          v?.removeEventListener("seeked", end);
          ok(!!e);
        }, timer = setTimeout(end, Number.isFinite(v.duration) ? 4000 : 60_000); // still being recorded: read up to there first
        v.addEventListener("seeked", end);
      });
      v.currentTime = to;
      if (!await done) return null;
    }
    if (!v) return null;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    c.getContext("2d").drawImage(v, 0, 0, W, H);
    kept.set(key, c);
    if (kept.size > 400) kept.delete(kept.keys().next().value);
    return c;
  };
  async function work() {
    if (busy) return;
    busy = true;
    while (!over && (wanted || queue.length)) {
      const job = wanted ?? queue.shift();
      if (job === wanted) wanted = null;
      const c = await take(job.src, job.sec).catch(() => null);
      if (!c || over) continue;
      job.to.getContext("2d").drawImage(c, 0, 0, job.to.width, job.to.height);
      job.to.dataset.seen = "1";
    }
    busy = false;
  }
  // A line of a list asks for its picture when it comes into view.
  const sight = new IntersectionObserver((list) => {
    for (const e of list) {
      if (!e.isIntersecting || !e.target.ask) continue;
      sight.unobserve(e.target);
      queue.push(e.target.ask);
      work();
    }
  }, { rootMargin: "120px" });
  return {
    /** For the pointer: only the last place asked for matters. */
    now(from, sec, to) {
      wanted = { src: from, sec, to };
      work();
    },
    /** For a list: one after the other, behind the pointer's, those in sight only. */
    later(from, sec, to) {
      to.ask = { src: from, sec, to };
      sight.observe(to);
    },
    stop() {
      over = true;
      queue.length = 0;
      wanted = null;
      sight.disconnect();
      kept.clear();
      close();
    },
  };
}
