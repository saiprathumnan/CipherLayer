// Cosmetic follow-through for a protected send. The page draws the user's own
// message bubble from what they typed, straight away, independently of the
// network request CipherLayer rewrites — so without this the screen keeps
// showing the raw values even though only placeholders left the browser.
// This swaps them for the placeholders that were actually sent, so the screen
// matches the wire. It changes nothing about what is sent.
//
// Deliberately generic (matches text, not provider-specific selectors) so it
// works on ChatGPT, Claude and Gemini alike, and deliberately skips anything
// the user can type into: rewriting an editable would fight the user's own
// cursor and could change what they send next.

import { buildMasker, type MaskPair } from "../maskText";

const SKIP_SELECTOR = [
  "textarea",
  "input",
  "select",
  "script",
  "style",
  "noscript",
  '[contenteditable]:not([contenteditable="false"])',
  "#cipherlayer-overlay-host"
].join(",");

/** Chat UIs may render the sent bubble a moment after the request starts, so keep watching briefly. */
const OBSERVE_MS = 15_000;

type Masker = (text: string) => string;

function maskTextNode(node: Text, mask: Masker): void {
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP_SELECTOR)) return;
  const before = node.nodeValue ?? "";
  const after = mask(before);
  if (after !== before) node.nodeValue = after;
}

function maskTree(root: Node, mask: Masker): void {
  if (root.nodeType === Node.TEXT_NODE) {
    maskTextNode(root as Text, mask);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;

  // Collect first, then write: changing text while walking would disturb the walk.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) textNodes.push(node as Text);
  for (const node of textNodes) maskTextNode(node, mask);
}

export function maskSentMessages(pairs: MaskPair[]): void {
  const mask = buildMasker(pairs);
  const root = document.body;
  if (!mask || !root) return;

  maskTree(root, mask);

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") {
        maskTree(record.target, mask);
      } else {
        record.addedNodes.forEach((added) => maskTree(added, mask));
      }
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  setTimeout(() => observer.disconnect(), OBSERVE_MS);
}
