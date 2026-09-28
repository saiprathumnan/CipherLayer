// DOM UI for the isolated-world content script. Uses a Shadow DOM host so the
// site's own CSS can't bleed into CipherLayer's UI (and vice versa).
//
// The shadow root is CLOSED: `host.shadowRoot` is null to any script on the
// page, so a page script can neither read what the toasts say (which reveals
// what kinds of data the user typed) nor reach the "Send unprotected" button.
// The button also ignores any click that is not a real user gesture
// (`event.isTrusted`), so even a script that somehow obtained a reference could
// not release a blocked send by calling `.click()`.

let container: HTMLElement | null = null;

function ensureContainer(): HTMLElement {
  if (container) return container;

  const host = document.createElement("div");
  host.id = "cipherlayer-overlay-host";
  host.style.all = "initial";
  (document.documentElement ?? document.body).appendChild(host);

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    .stack { position: fixed; bottom: 16px; right: 16px; z-index: 2147483647;
      display: flex; flex-direction: column; gap: 8px; align-items: flex-end;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    .card { background: #1a1a1a; color: #fff; border-radius: 8px; padding: 10px 14px;
      font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.25); max-width: 320px; }
    .card.warn { background: #4b1a1a; border: 1px solid #ff6b6b; }
    .card button { margin-top: 8px; background: #fff; color: #1a1a1a; border: none;
      border-radius: 4px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
  `;
  shadow.appendChild(style);

  const stack = document.createElement("div");
  stack.className = "stack";
  shadow.appendChild(stack);

  container = stack;
  return stack;
}

/** Brief, non-blocking, auto-dismissing. */
export function showToast(message: string, durationMs = 3500): void {
  const stack = ensureContainer();
  const card = document.createElement("div");
  card.className = "card";
  card.textContent = message;
  stack.appendChild(card);
  setTimeout(() => card.remove(), durationMs);
}

/**
 * Persistent warning. With `onOverride`, it has an explicit "Send unprotected"
 * action: fail-closed for high-risk situations, but an unrecoverable block
 * would make the extension unusable the moment the target site's request
 * shape drifts, so the user gets a deliberate, visible escape hatch rather
 * than a silent bypass. Without `onOverride` it is informational only.
 */
export function showBlockingWarning(message: string, onOverride?: () => void): () => void {
  const stack = ensureContainer();
  const card = document.createElement("div");
  card.className = "card warn";

  const text = document.createElement("div");
  text.textContent = message;
  card.appendChild(text);

  if (onOverride) {
    const button = document.createElement("button");
    button.textContent = "Send unprotected";
    button.addEventListener("click", (event) => {
      if (!event.isTrusted) return; // a script-generated click is not the user's decision
      onOverride();
      card.remove();
    });
    card.appendChild(button);
  }

  stack.appendChild(card);
  return () => card.remove();
}
