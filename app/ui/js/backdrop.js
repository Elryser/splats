// 1.3.10: on a phone, the page behind an open menu or card is blurred, as behind the burger menu.
// The menus of the bar (friends, account) also open centred under the bar there (see app.css, "pop-open").

export const PHONE = "(max-width: 720px)";

export const isPhone = () => globalThis.matchMedia?.(PHONE).matches ?? false;

/** Blurs the page behind (on a phone only), or clears it. */
export function blurBehind(on) {
  document.body.classList.toggle("pop-open", !!on && isPhone());
}
