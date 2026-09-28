/**
 * The hostname the page's own origin belongs to. `location.hostname` is empty
 * inside an about:blank or srcdoc frame, but such a frame inherits its
 * creator's origin, and `window.origin` reports it — so a frame the page
 * creates on a supported site is recognized as that site and gets the same
 * interception, instead of being an unprotected fresh JavaScript realm.
 * A sandboxed frame with an opaque origin reports "null" and gets nothing.
 */
export function currentHostname(win: { origin?: string; location: { hostname: string } }): string {
  try {
    const origin = win.origin;
    if (origin && origin !== "null") return new URL(origin).hostname;
  } catch {
    // fall through to location.hostname
  }
  return win.location.hostname;
}
