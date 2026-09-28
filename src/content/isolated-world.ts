// ISOLATED-world content script — runs on every site listed in
// manifest.config.ts's content_scripts `matches` (ChatGPT, Claude, Gemini).
// Has chrome.* API access (the MAIN-world interceptor in main-world.ts does
// not) — this is where detection/sanitization actually run and where vault
// token requests get relayed to the background worker (vaultTokenProvider.ts).
// Nothing in this file is provider-specific — that all lives in @browser/adapters,
// which main-world.ts consults to decide what to extract in the first place.
//
// Talks to main-world.ts over a private MessageChannel (shared/secureChannel.ts,
// shared/protocol.ts), NOT over window.postMessage: window is readable and
// writable by every script in the page, so anything sent there could be forged
// or observed. The port is handed only to the MAIN-world script.

import { detect } from "@core/detector";
import { sanitize } from "@core/sanitizer";
import { vaultTokenProvider } from "./vaultTokenProvider";
import { LIMITS, type BlockedReason } from "./shared/protocol";
import { currentHostname } from "./shared/hostname";
import { connectFromIsolated, isChannelDownNotice } from "./shared/secureChannel";
import { serveIsolated, type SanitizeOutcome } from "./isolatedServer";
import { showBlockingWarning, showToast } from "./ui/overlay";
import { maskSentMessages } from "./ui/maskSent";
import type { MaskPair } from "./maskText";

console.info(`[CipherLayer] content script loaded on ${currentHostname(window)} (build ${__CL_BUILD__})`);

// Vault-backed: the same value always relays to the same HMAC-derived suffix
// (deterministic, so the same identifier keeps the same placeholder), and the
// background worker persists an encrypted record of the original ONLY if the
// user has enabled reverse mapping — see vault/index.ts.
const getSuffix = vaultTokenProvider();

interface ProtectedOutcome extends SanitizeOutcome {
  typeCounts: Map<string, number>;
  maskPairs: MaskPair[];
}

async function sanitizeTexts(texts: string[]): Promise<ProtectedOutcome> {
  let protectedCount = 0;
  const typeCounts = new Map<string, number>();
  const maskPairs: MaskPair[] = [];

  const sanitizedTexts = await Promise.all(
    texts.map(async (text) => {
      const detections = detect(text);
      if (detections.length === 0) return text;

      const { sanitizedText, replacements } = await sanitize(text, detections, getSuffix);
      protectedCount += replacements.length;
      for (const r of replacements) {
        typeCounts.set(r.type, (typeCounts.get(r.type) ?? 0) + 1);
        maskPairs.push({ original: r.originalValue, token: r.token });
      }
      return sanitizedText;
    })
  );

  return { sanitizedTexts, protectedCount, typeCounts, maskPairs };
}

function afterProtected({ typeCounts, maskPairs }: ProtectedOutcome): void {
  // One message per send (not one per value), capped per type: the background
  // rejects anything larger, and one message can't race another's read-modify-write.
  const counts = Object.fromEntries([...typeCounts].map(([type, count]) => [type, Math.min(count, 1000)]));
  try {
    void chrome.runtime.sendMessage({ type: "cipherlayer/detections", counts }).catch(() => {
      // Background may be asleep/restarting (MV3 service workers are
      // ephemeral) — the popup count just misses this update, nothing
      // user-facing depends on the message being delivered.
    });
  } catch {
    // Synchronous throw (extension context invalidated) — same story;
    // never let a stats increment cost the user their popup.
  }
  const summary = [...typeCounts.entries()].map(([type, count]) => `${count} ${type}`).join(", ");
  showToast(`🔒 Protected: ${summary}`);

  // The page has already drawn the message bubble from what the user typed;
  // make the screen show the placeholders that were actually sent. Purely
  // cosmetic, so a failure here must never affect the (already answered) send.
  try {
    maskSentMessages(maskPairs);
  } catch (err) {
    console.error("[CipherLayer] could not update the on-screen message —", err);
  }
}

const RELOAD_HINT = "If you just reloaded or updated the extension, reload this tab and try again.";
const MB = (LIMITS.MAX_TOTAL_CHARS / 1_000_000).toFixed(0);

const BLOCKED_MESSAGES: Record<BlockedReason, string> = {
  "schema-mismatch":
    "CipherLayer couldn't verify this message is safe to send (the site's request format may have changed) and blocked it.",
  "sanitize-failed": `CipherLayer hit an error while protecting this message and blocked it. ${RELOAD_HINT}`,
  "sanitize-timeout": `CipherLayer didn't finish protecting this message in time and blocked it. ${RELOAD_HINT}`,
  "final-scan-failed":
    "CipherLayer's final safety check found a value that may not have been fully protected and blocked this message.",
  "unreadable-body":
    "The site sent this message in a form CipherLayer can't read, so it couldn't check it and blocked it. The site's request format may have changed.",
  "input-too-large": `This message is larger than the ${MB} million characters CipherLayer will check, so it was blocked.`
};

let channelDownBanner: (() => void) | null = null;

// The MAIN world could not reach us (the extension was probably reloaded under
// this tab). This hint is unauthenticated, so it can only ever show an
// informational banner — there is no override to offer, because there is no
// trusted way to deliver one.
window.addEventListener("message", (event) => {
  if (event.source !== window || !isChannelDownNotice(event.data)) return;
  if (channelDownBanner) return;
  channelDownBanner = showBlockingWarning(
    `CipherLayer couldn't reach its protection engine on this page, so a message was blocked. ${RELOAD_HINT} [build ${__CL_BUILD__}]`
  );
});

void connectFromIsolated(window).then((port) =>
  serveIsolated(port, {
    sanitize: sanitizeTexts,
    afterProtected,
    // The build stamp makes a screenshot self-identifying: a tab still running
    // pre-reload scripts shows a banner with NO stamp at all.
    showBlocked: (msg, override) => showBlockingWarning(`${BLOCKED_MESSAGES[msg.reason]} [build ${__CL_BUILD__}]`, override)
  })
);
