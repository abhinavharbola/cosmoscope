export function createDialog(root, card, close, fallback = null) {
  let returnTo = null;

  function toggle(force) {
    const open = force === undefined ? root.hidden : force;
    const wasHidden = root.hidden;
    root.hidden = !open;
    if (open) {
      if (wasHidden) returnTo = document.activeElement;
      card.focus();
    } else if (!wasHidden) {
      const target = returnTo && returnTo.focus && !returnTo.closest("[hidden]") ? returnTo : fallback;
      returnTo = null;
      if (target && target.focus) target.focus();
    }
  }

  root.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const stops = [card, ...card.querySelectorAll("a[href], button:not([disabled])")];
    const at = stops.indexOf(document.activeElement);
    const step = e.shiftKey ? -1 : 1;
    stops[(at + step + stops.length) % stops.length].focus();
  });

  close.addEventListener("click", () => toggle(false));

  root.addEventListener("click", (e) => {
    if (e.target === root) toggle(false);
  });

  return { toggle, isOpen: () => !root.hidden };
}


