// Validation for everything the background service worker accepts. The worker
// is the only place the vault's keys are used, so it must not trust a message
// just because it arrived: check WHO sent it, then that it has exactly the
// expected shape and size.
//
// Only this extension's own content scripts can reach these handlers today (the
// manifest declares no `externally_connectable`), so this is defense in depth —
// it keeps that true if the manifest ever changes, and stops a bug in a
// content script from writing unbounded or malformed data into storage.

import { DATA_TYPES, type DataType } from "@core/detector/types";

/** Longest single value (as typed, or normalized) the vault will accept. */
export const MAX_VALUE_CHARS = 10_000;

const SUFFIX_PATTERN = /^[0-9a-f]{8,64}$/;
const MAX_COUNT_PER_TYPE = 1000;

export type ValidatedMessage =
  | { kind: "detections"; counts: Partial<Record<DataType, number>> }
  | { kind: "token"; dataType: DataType; normalizedValue: string; originalValue: string }
  | { kind: "reverse"; dataType: DataType; suffix: string };

function isDataType(value: unknown): value is DataType {
  return typeof value === "string" && (DATA_TYPES as readonly string[]).includes(value);
}

function isValue(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_VALUE_CHARS;
}

/** Returns the checked message, or null if it is not exactly one of the three the worker serves. */
export function validateMessage(message: unknown): ValidatedMessage | null {
  if (typeof message !== "object" || message === null || Array.isArray(message)) return null;
  const m = message as Record<string, unknown>;

  if (m.type === "cipherlayer/detections") {
    const raw = m.counts;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    const counts: Partial<Record<DataType, number>> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!isDataType(key)) return null;
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_COUNT_PER_TYPE) return null;
      counts[key] = value;
    }
    return Object.keys(counts).length > 0 ? { kind: "detections", counts } : null;
  }

  if (m.type === "cipherlayer/vault-get-or-create-token") {
    if (!isDataType(m.dataType) || !isValue(m.normalizedValue) || !isValue(m.originalValue)) return null;
    return { kind: "token", dataType: m.dataType, normalizedValue: m.normalizedValue, originalValue: m.originalValue };
  }

  if (m.type === "cipherlayer/vault-reverse-lookup") {
    if (!isDataType(m.dataType) || typeof m.suffix !== "string" || !SUFFIX_PATTERN.test(m.suffix)) return null;
    return { kind: "reverse", dataType: m.dataType, suffix: m.suffix };
  }

  return null;
}

export interface SenderLike {
  id?: string;
  origin?: string;
  url?: string;
  tab?: { url?: string };
}

function hostnameOf(url: string | undefined): string | null {
  if (!url || url === "null") return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * True only for a content script of THIS extension running on a supported site.
 * A frame the page creates (about:blank) reports no useful URL of its own, so
 * the top-level tab's site is accepted as the fallback.
 */
export function isTrustedSender(sender: SenderLike, runtimeId: string, isSupportedHost: (hostname: string) => boolean): boolean {
  if (sender.id !== runtimeId) return false;
  if (!sender.tab) return false; // the popup and the worker itself have no tab; they never send these messages
  const hosts = [hostnameOf(sender.origin), hostnameOf(sender.url), hostnameOf(sender.tab.url)];
  return hosts.some((h) => h !== null && isSupportedHost(h));
}
