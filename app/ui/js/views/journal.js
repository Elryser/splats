// Journal: how it felt (smooth, normal, heavy) and a free tag, on a match or a session.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";

const FEELS = ["smooth", "normal", "heavy"];

export function journalWidget(ctx, target, current) {
  const box = h("div", { class: "journal" });
  let feel = current?.feel ?? null;
  let tag = current?.tag ?? "";
  const save = async () => {
    try {
      await ctx.api.post("/api/journal", { target, feel, tag });
      status.textContent = t("journal.saved");
    } catch {
      status.textContent = t("common.error");
    }
  };
  const status = h("span", { class: "dim journal-status", "aria-live": "polite" });
  const draw = () => {
    const input = h("input", { class: "input small", value: tag, maxlength: "30", placeholder: t("journal.tagPlaceholder"), "aria-label": t("journal.tag") });
    input.addEventListener("change", () => {
      tag = input.value.trim();
      save();
    });
    mount(box,
      h("span", { class: "journal-label" }, t("journal.feel")),
      h("div", { class: "chip-group", role: "radiogroup", "aria-label": t("journal.feel") },
        FEELS.map((f) => h("button", {
          type: "button", class: ["btn-small", `feel-${f}`], role: "radio", "aria-checked": feel === f ? "true" : "false", "aria-pressed": feel === f ? "true" : "false",
          onClick: () => {
            feel = feel === f ? null : f;
            draw();
            save();
          },
        }, t(`journal.${f}`)))),
      input,
      status);
  };
  draw();
  return box;
}
