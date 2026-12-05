// Choosing a .splats file and restoring it: used by Settings and by the welcome screen.
import { h } from "../dom.js";
import { t } from "../i18n.js";

/** A button that opens a file picker, then a confirm step, then restores. onDone(result) after success. */
export function restoreButton(ctx, onDone, cls = "btn-small") {
  const msg = h("p", { class: "muted", role: "status", style: { margin: 0 } });
  const input = h("input", { type: "file", accept: ".splats", hidden: true });
  const wrap = h("div", { class: "restore" });
  const pickBtn = h("button", { type: "button", class: cls, onClick: () => input.click() }, t("backup.restore"));
  const idle = () => wrap.replaceChildren(pickBtn, input, msg);
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    msg.textContent = "";
    wrap.replaceChildren(
      h("p", { style: { margin: 0 } }, t("backup.confirmText", { file: file.name })),
      h("div", { class: "patch-row" },
        h("button", { type: "button", class: `${cls} danger`, onClick: async (e) => {
          e.target.disabled = true;
          msg.textContent = t("backup.restoring");
          wrap.append(msg);
          try {
            const r = await ctx.api.upload("/api/restore", file);
            input.value = "";
            idle();
            msg.textContent = t("backup.restored", { n: r.matches });
            onDone?.(r);
          } catch (err) {
            input.value = "";
            idle();
            msg.textContent = err.code === "bad_backup" ? t("backup.bad") : err.code === "too_big" ? t("backup.tooBig") : t("common.error", { msg: err.message });
          }
        } }, t("backup.confirm")),
        h("button", { type: "button", class: "btn-small", onClick: () => { input.value = ""; idle(); } }, t("team.cancel"))));
  });
  idle();
  return wrap;
}
