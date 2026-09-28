# Original design overview (historical)

> **This is a historical document, not a description of the current software.** It was written at the specification stage, before any code existed, and is kept for reference. Read [`docs/README.md`](../README.md) and the [architecture overview](../architecture/overview.md) for what CipherLayer actually does.
>
> Where it differs from the implementation:
>
> | This document says | The implementation |
> |---|---|
> | Placeholders like `<PAN_01>` or `<PAN_a83f2c>` (six hex characters) | `<PAN_1a2b3c4d>`: eight hex characters ([vault and tokens](../cryptography/vault-and-tokens.md)) |
> | Four transformation modes (redaction, tokenization, pseudonymization, synthetic replacement) | One: deterministic keyed placeholder |
> | Encrypted local mapping, so responses can be restored | Stateless by default; the optional encrypted store exists but is off and has no interface |
> | Data types include driving licence, database URLs and custom user patterns | Fourteen types, none of those three ([detector reference](../reference/detector-reference.md)) |
> | Providers "ChatGPT, Claude, Gemini, Copilot, and similar" | ChatGPT, Claude and Gemini only |
> | "Users can see what was detected" (transparency) | A short toast and a daily count by type; no dashboard or per-item list |
> | "Final outbound verification" | Implemented as the final scan, which blocks only on HIGH findings |
>
> The sections referred to as documents 02–18 in the original (`03-detection-engine.md`, `04-transformation-modes.md`, and so on) were never written. Their links now point to the matching sections of the design document [`CipherLayer.md`](../../CipherLayer.md), which is also a vision, not a description of the code.

**Original status line:** Planned (specification stage: no implementation existed at the time)

---

## 1.1 What CipherLayer is

CipherLayer is a local privacy layer that sits between a user and external AI interfaces (ChatGPT, Claude, Gemini, Copilot, and similar web-based assistants). It detects sensitive-looking data before it leaves the user's device, replaces it with a deterministic pseudonym or a format-compatible synthetic value, and lets the external AI reason about the sanitized text without ever receiving the original value.

```text
User input
   ↓
Local interception
   ↓
Sensitive-data detection
   ↓
Classification
   ↓
Local transformation
   ↓
Sanitized prompt
   ↓
External AI
```

The original sensitive value should **never need to reach the external AI provider.**

### Data types in scope (v1 target list)

Aadhaar-like numbers, PAN-like identifiers, passport numbers, driving-license-like identifiers, phone numbers, email addresses, API keys, access tokens, JWTs, private keys, database connection strings, IP addresses, bank-account-like numbers, UPI IDs, credit/debit-card-like numbers, names and addresses, and custom user-defined patterns. See the full catalog in [`CipherLayer.md`](../../CipherLayer.md) §10 (Data Types).

CipherLayer protects data that **merely looks sensitive**, even if it's fake — `1234567890` does not need to be a valid Aadhaar number for the system to intervene if the user has that pattern enabled. See [§1.4 The fake-data requirement](#14-the-fake-data-requirement).

---

## 1.2 The problem

People increasingly paste private information into AI assistants:

```text
"My Aadhaar number is 1234567890."
"Here is my PAN: ABCDE1234F."
"Use this API key: sk-xxxxxxxxxxxxxxxx"
"My friend's phone number is +91XXXXXXXXXX."
```

Once a raw value is submitted to an external service, the user no longer controls its entire lifecycle. Downstream locations can include request processing systems, application logs, safety systems, analytics, debugging infrastructure, backups, conversation history, and provider-controlled storage — the exact handling depends on the provider, product, account type, settings, and policy, none of which the user can verify from the client side.

CipherLayer's answer is not "trust the provider's retention policy harder." It's:

> **Do not send the sensitive value in the first place.**

---

## 1.3 Core design principle

**Local detection, local transformation, external reasoning.**

The external AI should receive:

```text
My Aadhaar number is <AADHAAR_01>.
```

or, depending on the selected mode, a synthetic value:

```text
My Aadhaar number is 5831047261.
```

The original value never leaves the user's machine. See [`CipherLayer.md`](../../CipherLayer.md) §5 (Hashing vs Tokenization vs Pseudonymization) for the planned transformation strategies (redaction, tokenization, HMAC pseudonymization, synthetic replacement) and when each was meant to apply. Only the keyed-token strategy is implemented.

---

## 1.4 The fake-data requirement

This is one of the most important design requirements in the project: **CipherLayer must not attempt to determine whether a sensitive-looking value is real before protecting it.**

`1234567890` might be a real identifier, a fake example, test data, a random number, or someone else's identifier — CipherLayer has no reliable way to know, and trying to guess is a liability, not a feature. The detection engine answers:

> "Does this resemble a protected data type?"

not:

> "Is this definitely a real person's identifier?"

Therefore: **looks sensitive → protect it.** This is what prevents a user from accidentally leaking something because the system incorrectly classified it as "obviously fake." See [`CipherLayer.md`](../../CipherLayer.md) §9 (Confidence System) for how confidence scores were meant to be used without ever downgrading to "safe to send."

---

## 1.5 Terminology

| Term | Definition | Example |
|---|---|---|
| **Detection** | Identify text that resembles a sensitive data type | `ABCDE1234F` → looks like a PAN pattern |
| **Classification** | Determine *which* sensitive type was detected | `ABCDE1234F` → `PAN` |
| **Redaction** | Replace the value with an obvious placeholder | `ABCDE1234F` → `<PAN_01>` |
| **Tokenization** | Replace with a token that has no useful meaning outside the local system | `ABCDE1234F` → `<PAN_a83f2c>` |
| **Pseudonymization** | Replace with a *stable* synthetic identity — same input, same output, every time | Sai's Aadhaar `1234567890` → always `5831047261` externally |
| **Synthetic replacement** | Generate a fake value that follows the expected format | `ABCDE1234F` → `QWERT6789K` |

Full detail and worked examples for each are in [`CipherLayer.md`](../../CipherLayer.md) §4 and §5.

---

## 1.6 Unique differentiator

Many tools can "detect PII." That alone isn't the product. The differentiator is:

> **Make external AI useful without requiring the external AI to receive the original private data.**

That requires all of the following working together, not any one in isolation:

```text
Detection
+ Local pseudonymization
+ Consistent identity across a conversation (and across conversations)
+ Encrypted mapping, stored only locally
+ Provider-independent interception
+ Final outbound verification (never trust the first transformation blindly)
```

---

## 1.7 Project positioning

CipherLayer is **a privacy firewall for generative AI.**

It is *not* a chatbot, not another AI model, and not a cloud DLP platform. It is a local security layer between the user and the AI:

```text
YOU
  ↓
CIPHERLAYER
  ↓
AI
```

### One-line definition

> **CipherLayer is a local-first privacy firewall that detects sensitive-looking information and transforms it before it reaches external generative AI systems, while preserving enough context for the AI to remain useful.**

### Tagline candidates

- **Your data. Your machine. Your boundary.** (primary)
- Let AI see the context, not the secret.
- Think with AI. Keep your secrets local.
- Privacy before the prompt.

### Golden rule

```text
IF DATA IS SENSITIVE OR LOOKS SENSITIVE
AND THE DESTINATION IS EXTERNAL
THEN
    TRANSFORM LOCALLY
BEFORE
    TRANSMISSION
```

**The privacy boundary exists before the network boundary.**

---

## 1.8 Success criteria

CipherLayer is successful along seven axes:

| Axis | Definition |
|---|---|
| **Privacy** | Raw protected values do not leave the machine |
| **Utility** | AI responses remain useful despite transformation |
| **Consistency** | The same entity maps to the same pseudonym throughout and across conversations |
| **Performance** | Transformation is nearly invisible to the user (see [`CipherLayer.md`](../../CipherLayer.md) §50, Performance Goals; measured results are in [testing](../development/testing.md#performance-measurements)) |
| **Security** | Local mappings are encrypted at rest |
| **Transparency** | Users can see what was detected and transformed |
| **Extensibility** | New detectors can be added without rewriting the engine |

---

## 1.9 Non-goals

CipherLayer explicitly does **not** attempt to:

- guarantee absolute privacy
- replace antivirus or endpoint security software
- inspect encrypted traffic indiscriminately
- upload user data to a central server
- determine with certainty whether an identifier belongs to a real person
- claim external AI providers cannot store sanitized content
- automatically deanonymize every AI response (reverse mapping is opt-in; see [`CipherLayer.md`](../../CipherLayer.md) §22)

The original pointed to a privacy-and-compliance document for the precise statement of guarantees and limitations. That document was never written. The current statement is [security limitations](../security/security-limitations.md) together with the [security model](../security/security-model.md).
