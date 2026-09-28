# CipherLayer

> **Local-first privacy middleware for AI chats.**
>
> Detect sensitive-looking data before it leaves your device, replace it with deterministic pseudonyms or safe synthetic values, and let external AI systems work with context without receiving the original secrets.

> **Status of this document: design vision, not a description of the software.** It was written before the code and describes the intended product, including features that do not exist (protection modes, synthetic values, custom rules, a dashboard, a CLI, an API, an SDK, local-AI integration) and details the implementation does differently (for example, the design uses six-character token suffixes and an entries array; the code uses eight hex characters and one storage record per value, and stores nothing by default). For what the software actually does, read [`docs/README.md`](docs/README.md). Known differences are listed in the [documentation audit](docs/documentation-audit.md#design-document-versus-implementation).

---

## 1. Project Overview

**CipherLayer** is a local privacy layer designed to sit between a user and external AI interfaces such as ChatGPT, Claude, Gemini, and other web-based assistants.

Its core purpose is simple:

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

The original sensitive value should **never need to reach the external AI provider**.

Examples of data CipherLayer can protect:

- Aadhaar-like numbers
- PAN-like identifiers
- Passport numbers
- Driver's-license-like identifiers
- Phone numbers
- Email addresses
- API keys
- Access tokens
- JWTs
- Private keys
- Database connection strings
- IP addresses
- Bank-account-like numbers
- UPI IDs
- Credit/debit-card-like numbers
- Names and addresses
- Custom user-defined sensitive patterns

The system should protect **data that merely looks sensitive**, even if it is fake.

For example:

```text
1234567890
```

does not need to be a valid Aadhaar number for the privacy layer to intervene if the user has configured that pattern for protection.

---

# 2. The Problem

People increasingly paste private information into AI assistants.

Examples:

```text
"My Aadhaar number is 1234567890."
```

```text
"Here is my PAN: ABCDE1234F."
```

```text
"Use this API key: sk-xxxxxxxxxxxxxxxx"
```

```text
"My friend's phone number is +91XXXXXXXXXX."
```

The problem is that once the raw value is submitted to an external service, the user no longer controls the entire lifecycle of that data.

Possible downstream locations can include:

- request processing systems
- application logs
- safety systems
- analytics systems
- debugging infrastructure
- backups
- conversation history
- provider-controlled storage

The exact handling depends on the provider, product, account type, settings, and policies.

CipherLayer takes a different approach:

> **Do not send the sensitive value in the first place.**

---

# 3. Core Design Principle

## Local detection, local transformation, external reasoning.

The external AI should receive:

```text
My Aadhaar number is <AADHAAR_01>.
```

instead of:

```text
My Aadhaar number is 1234567890.
```

Or, depending on the selected mode:

```text
My Aadhaar number is 5831047261.
```

where `5831047261` is a locally generated synthetic replacement.

The original value remains inside the user's machine.

---

# 4. Important Terminology

## 4.1 Detection

Identify text that resembles a sensitive data type.

Example:

```text
ABCDE1234F
```

→ likely PAN pattern.

---

## 4.2 Classification

Determine what kind of sensitive value was detected.

Example:

```text
ABCDE1234F
```

→ `PAN`

---

## 4.3 Redaction

Replace the value with an obvious placeholder.

```text
ABCDE1234F
```

becomes:

```text
<PAN_01>
```

---

## 4.4 Tokenization

Replace a sensitive value with a token that has no useful meaning outside the local system.

```text
ABCDE1234F
```

becomes:

```text
<PAN_a83f2c>
```

---

## 4.5 Pseudonymization

Replace the value with a stable synthetic identity.

Example:

```text
Original:
Sai's Aadhaar → 1234567890

External AI sees:
Sai's Aadhaar → 5831047261
```

The same original value can map to the same pseudonym locally.

---

## 4.6 Synthetic Replacement

Generate a fake value that follows the expected format.

Example:

```text
Original:
ABCDE1234F

External AI:
QWERT6789K
```

This is useful when the AI needs realistic formatting.

---

# 5. Hashing vs Tokenization vs Pseudonymization

A major architectural decision:

**Do not blindly use plain SHA-256 hashing for everything.**

Example:

```text
SHA256(1234567890)
```

is deterministic, but predictable low-entropy identifiers can potentially be brute-forced.

Instead, CipherLayer should support:

### Mode A — Random Token

```text
<AADHAAR_8F31A2>
```

Best for maximum privacy.

---

### Mode B — Keyed Deterministic Token

Use:

```text
HMAC-SHA256(secret_key, normalized_value)
```

This allows the same input to consistently map to the same token without exposing a plain hash.

Example:

```text
Input:
1234567890

HMAC:
8f31a2...

Token:
<AADHAAR_8F31A2>
```

The secret HMAC key remains local.

---

### Mode C — Synthetic Replacement

Generate a format-compatible fake value.

Example:

```text
1234567890
      ↓
5831047261
```

This is useful when the AI needs to reason about a value as a realistic identifier.

---

### Mode D — Full Redaction

```text
1234567890
      ↓
[REDACTED]
```

Highest simplicity.

---

# 6. User's Core Experience

The user should not need to think about privacy every time.

They simply type:

```text
My friend's PAN is ABCDE1234F.
Can you explain whether this format is valid?
```

CipherLayer intercepts it locally.

It becomes:

```text
My friend's PAN is <PAN_01>.
Can you explain whether this format is valid?
```

Only then does it reach the AI provider.

---

# 7. The Fake-Data Requirement

This is one of the most important design requirements.

CipherLayer must **not attempt to determine whether the sensitive value is real before protecting it.**

For example:

```text
1234567890
```

might be:

- a real identifier
- a fake example
- test data
- a random number
- somebody else's identifier

The privacy engine should primarily answer:

> "Does this resemble a protected data type?"

not:

> "Is this definitely a real person's identifier?"

Therefore:

```text
Looks sensitive → protect it.
```

This prevents the user from accidentally leaking something merely because the system incorrectly classified it as fake.

---

# 8. Detection Engine

The detection engine should combine multiple techniques.

## 8.1 Regex Detection

Fast pattern matching.

Examples:

```text
PAN-like:
[A-Z]{5}[0-9]{4}[A-Z]

Phone-like:
\+91[\s-]?[6-9][0-9]{9}

Email:
local-part@domain

JWT-like:
xxxxx.yyyyy.zzzzz

API-key-like:
provider-specific prefixes + entropy
```

Regex should be treated as a first-pass detector, not absolute proof.

---

## 8.2 Context Detection

Context can increase confidence.

Example:

```text
Aadhaar: 1234567890
```

is more suspicious than:

```text
Order ID: 1234567890
```

The detector can inspect nearby words:

```text
aadhaar
aadhar
pan
passport
license
driver
phone
mobile
email
api key
token
secret
password
private key
```

---

## 8.3 Entropy Detection

Useful for detecting secrets that do not have a fixed format.

Example:

```text
sk_live_...
ghp_...
random-long-token...
```

High entropy can indicate:

- API keys
- authentication tokens
- session identifiers
- secrets

---

## 8.4 Checksum / Validation

Where an identifier has a documented validation mechanism, CipherLayer can optionally use it.

However:

> Validation must never be required for protection.

A failed validation should not automatically mean "safe."

---

# 9. Confidence System

Every detection can have a confidence score internally.

Example:

```text
Candidate:
ABCDE1234F

Pattern match:      +0.80
Context match:      +0.15
Checksum:           +0.05
--------------------------------
Confidence:          1.00
```

But do not expose a "safe" decision based solely on this score.

Instead:

```text
HIGH CONFIDENCE → automatically transform
MEDIUM CONFIDENCE → transform or warn based on policy
LOW CONFIDENCE → optional warning
```

The default should favor privacy.

---

# 10. Data Types

Initial detectors:

```text
AADHAAR
PAN
PHONE
EMAIL
PASSPORT
DRIVING_LICENSE
BANK_ACCOUNT
UPI_ID
CREDIT_CARD
API_KEY
ACCESS_TOKEN
JWT
PRIVATE_KEY
PASSWORD
DATABASE_URL
IP_ADDRESS
MAC_ADDRESS
PERSON_NAME
ADDRESS
CUSTOM_SECRET
```

The architecture must support plugins for additional detectors.

---

# 11. Architecture

```text
                     ┌──────────────────────┐
                     │       USER           │
                     └──────────┬───────────┘
                                │
                                ▼
                     ┌──────────────────────┐
                     │ Input / Clipboard    │
                     │ Interceptor           │
                     └──────────┬───────────┘
                                │
                                ▼
                     ┌──────────────────────┐
                     │ Detection Engine     │
                     │ Regex + Context +   │
                     │ Entropy + Rules     │
                     └──────────┬───────────┘
                                │
                                ▼
                     ┌──────────────────────┐
                     │ Classification      │
                     └──────────┬───────────┘
                                │
                                ▼
                     ┌──────────────────────┐
                     │ Privacy Policy      │
                     │ Engine              │
                     └──────────┬───────────┘
                                │
                  ┌─────────────┼─────────────┐
                  │             │             │
                  ▼             ▼             ▼
              REDACT        TOKENIZE      SYNTHETIC
                  │             │             │
                  └─────────────┼─────────────┘
                                │
                                ▼
                     ┌──────────────────────┐
                     │ Sanitized Prompt    │
                     └──────────┬───────────┘
                                │
                                ▼
                ┌────────────────────────────────┐
                │ ChatGPT / Claude / Gemini / AI │
                └────────────────────────────────┘
```

---

# 12. Local Vault

Sensitive mappings should remain local.

Example:

```json
{
  "version": 1,
  "entries": [
    {
      "id": "AADHAAR_01",
      "type": "AADHAAR",
      "original": "<encrypted locally>",
      "token": "<AADHAAR_01>",
      "created_at": "..."
    }
  ]
}
```

The actual original value must be encrypted at rest.

---

# 13. Encryption

The vault should use authenticated encryption such as:

```text
AES-256-GCM
```

or another modern authenticated-encryption construction.

The encryption key should **not** be stored as plaintext beside the vault.

Possible key sources:

- OS credential/keychain APIs
- Windows Credential Manager
- macOS Keychain
- Linux Secret Service
- user-derived key with a strong KDF

Never:

```text
config.json
{
  "master_key": "123456"
}
```

---

# 14. No External Server by Default

The first version should be:

```text
LOCAL ONLY
```

No central server is required.

That means:

```text
User
 ↓
CipherLayer
 ↓
External AI
```

not:

```text
User
 ↓
CipherLayer Server
 ↓
AI
```

A server-based architecture would create another place where sensitive information could leak.

---

# 15. Browser Extension

The primary interface can be a browser extension.

Target websites:

```text
ChatGPT
Claude
Gemini
Microsoft Copilot
Perplexity
other configurable AI interfaces
```

The extension should detect text before submission where technically possible.

Potential interception points:

```text
paste
typing
drag/drop
form submission
send button
keyboard shortcut
```

---

# 16. Clipboard Protection

A second layer can monitor clipboard operations.

Example:

User copies:

```text
ABCDE1234F
```

CipherLayer recognizes:

```text
PAN
```

and offers:

```text
Sensitive data detected.

[Pseudonymize] [Redact] [Paste Anyway]
```

For high-risk secrets:

```text
API key detected.

External submission blocked.

[Sanitize] [Cancel]
```

---

# 17. Important Browser Security Limitation

A browser extension cannot guarantee control over every possible data path.

For example, a webpage may:

- transform text internally
- use unusual input mechanisms
- submit through JavaScript
- use contenteditable elements
- send data through nonstandard requests

Therefore the project should have defense-in-depth.

Possible architecture:

```text
Browser Extension
       +
Local Proxy
       +
Optional OS Clipboard Guard
```

The local proxy can provide stronger coverage for applications that respect system networking configuration.

---

# 18. Multi-Provider Support

The transformation engine must remain provider-independent.

```text
                    CipherLayer Core
                          │
          ┌───────────────┼───────────────┐
          │               │               │
       ChatGPT          Claude         Gemini
```

Provider adapters should only understand:

- where user input occurs
- how submission happens
- what UI needs interception

The privacy engine itself should not depend on a specific AI company.

---

# 19. Consistency Across Conversations

One powerful feature:

```text
Same sensitive value
        ↓
Same pseudonym
```

Example:

Conversation 1:

```text
My friend <PERSON_01> has PAN <PAN_01>.
```

Conversation 2:

```text
<PAN_01> was issued in 2024.
```

The AI can reason consistently without knowing the real PAN.

This is especially useful for:

- debugging
- document analysis
- long conversations
- software development
- customer-support simulations
- personal assistants

---

# 20. Entity Pseudonymization

Instead of only protecting numbers, CipherLayer can protect entities.

Example:

```text
Sai Prathumnan
```

becomes:

```text
<Person_01>
```

and:

```text
Janani
```

becomes:

```text
<Person_02>
```

The same entity can remain consistent throughout the conversation.

---

# 21. Structured Synthetic Data

For some data types, simple tokens are not enough.

Example:

User asks:

```text
Generate SQL using my customer records.
```

The AI needs realistic-looking data.

CipherLayer can transform:

```text
Aadhaar:
1234567890

PAN:
ABCDE1234F

Phone:
9876543210
```

into:

```text
Aadhaar:
5831047261

PAN:
QWERT6789K

Phone:
8123456789
```

The replacements must be generated locally.

---

# 22. Reverse Mapping

If the user explicitly wants it, CipherLayer can locally restore placeholders.

Example AI response:

```text
<PAN_01> should be stored in the encrypted customer table.
```

Local rendering can become:

```text
ABCDE1234F should be stored in the encrypted customer table.
```

However:

> Automatic restoration should be opt-in.

The safest default is to leave the response pseudonymized.

---

# 23. Important Security Rule

Never send the mapping table to the AI.

Do not send:

```json
{
  "<PAN_01>": "ABCDE1234F"
}
```

The external provider must never receive the mapping.

---

# 24. Prompt Integrity

CipherLayer must preserve the meaning of the user's prompt.

Original:

```text
My PAN is ABCDE1234F. Explain how to store it securely.
```

Sanitized:

```text
My PAN is <PAN_01>. Explain how to store it securely.
```

Only the sensitive value changes.

Do not unnecessarily rewrite:

- grammar
- intent
- punctuation
- surrounding context
- technical instructions

---

# 25. Security Policies

Example policy levels:

## Relaxed

Only obvious secrets are intercepted.

## Balanced

Protect common PII and secrets automatically.

## Strict

Protect anything matching configured sensitive patterns.

## Paranoid

Block uncertain sensitive-looking data until the user explicitly approves.

---

# 26. User Controls

Settings should include:

```text
Protection Mode
[Balanced]

Automatic Protection
[ON]

Protect Aadhaar
[ON]

Protect PAN
[ON]

Protect Phone Numbers
[ON]

Protect API Keys
[ON]

Protect Emails
[ON]

Protect Names
[OFF]

Protect IP Addresses
[OFF]
```

---

# 27. Custom Rules

Users should be able to define:

```text
Name:
College ID

Pattern:
SRM[0-9]{6}

Action:
Tokenize
```

This turns CipherLayer into a general-purpose privacy engine.

---

# 28. Developer Mode

Developer mode can expose:

```text
Detected:
API_KEY

Confidence:
HIGH

Action:
TOKENIZE

Token:
<API_KEY_01>

Destination:
Claude

Status:
BLOCKED FROM EXTERNAL REQUEST
```

Never show the original secret in logs.

---

# 29. Privacy-Safe Logging

Logs should contain:

```text
[10:31:02] Detected PAN
[10:31:02] Action: TOKENIZE
[10:31:02] Destination: ChatGPT
```

Never:

```text
[10:31:02] Detected PAN ABCDE1234F
```

---

# 30. Audit Dashboard

A local dashboard can display:

```text
Protected Items Today
─────────────────────
Aadhaar        3
PAN            7
API Keys       2
Phone          8
Email         14
─────────────────────
Total          34
```

Additional metrics:

```text
AI requests protected
Potential leaks blocked
Provider destinations
Detection categories
False-positive overrides
```

The dashboard must not display raw sensitive values.

---

# 31. Leak Prevention

Before submission, perform a final scan.

Pipeline:

```text
Input
 ↓
Transform
 ↓
FINAL SECRET SCAN
 ↓
If raw secret remains:
       BLOCK
 ↓
Send
```

This is critical.

The system should never assume the first transformation succeeded.

---

# 32. Fail-Closed Principle

For high-risk secrets:

```text
If CipherLayer crashes:
    DO NOT SEND
```

Instead:

```text
Privacy protection unavailable.

Submission blocked.
```

For lower-risk data, users may configure fail-open behavior.

---

# 33. Provider Detection

The system can detect destination:

```text
chatgpt.com
claude.ai
gemini.google.com
copilot.microsoft.com
```

Then apply provider-specific policies.

Example:

```text
Claude → Strict
ChatGPT → Balanced
Gemini → Strict
Local Ollama → No transformation
```

---

# 34. Local AI Integration

Optional future feature:

Use a small local model for contextual classification.

Important rule:

> The local model can see the raw value because it runs locally.

Example:

```text
Text
 ↓
Local LLM
 ↓
Sensitive span classification
 ↓
Tokenization
 ↓
External AI
```

This should remain optional because deterministic rules are faster and easier to audit.

---

# 35. Architecture Components

Recommended modules:

```text
cipherlayer/
│
├── core/
│   ├── detector/
│   ├── classifier/
│   ├── tokenizer/
│   ├── pseudonymizer/
│   ├── synthetic/
│   ├── policy/
│   └── sanitizer/
│
├── vault/
│   ├── encryption/
│   ├── storage/
│   └── key_manager/
│
├── browser/
│   ├── content_script/
│   ├── background/
│   ├── popup/
│   └── adapters/
│
├── clipboard/
│
├── proxy/
│
├── dashboard/
│
├── rules/
│
├── tests/
│
└── docs/
```

---

# 36. Suggested Technology Stack

## Browser Extension

```text
TypeScript
React
Manifest V3
```

---

## Core Engine

Option 1:

```text
Rust
```

for a security-focused native engine.

Option 2:

```text
Python
```

for rapid prototyping.

Option 3:

```text
TypeScript
```

for a browser-first MVP.

Recommended long-term architecture:

```text
TypeScript extension
        +
Rust local security engine
```

---

# 37. Local Storage

Possible choices:

```text
SQLite
```

for structured metadata.

Encrypted fields for sensitive mappings.

Never store plaintext sensitive values unless absolutely necessary.

---

# 38. Threat Model

CipherLayer should explicitly defend against:

### Threat 1 — Accidental AI disclosure

User pastes a secret.

Protection:

```text
Local interception
```

---

### Threat 2 — Copy/paste leakage

Sensitive information exists in clipboard.

Protection:

```text
Clipboard detector
```

---

### Threat 3 — Malicious prompt or webpage behavior

A webpage attempts to access or manipulate data.

Protection:

```text
Extension permissions
content-security policy
minimal privileges
```

---

### Threat 4 — Local vault theft

Attacker obtains the local database.

Protection:

```text
Encryption at rest
OS keychain
memory hygiene
```

---

### Threat 5 — Logs leaking secrets

Protection:

```text
Secret-free logging
```

---

### Threat 6 — False negative

Detector misses a secret.

Protection:

```text
Multiple detectors
final outbound scan
fail-closed policies
```

---

# 39. What CipherLayer Does NOT Guarantee

This project must not claim:

> "Your data can never leak."

Instead:

> "CipherLayer is designed to prevent configured sensitive data from being transmitted to supported external AI interfaces by transforming it locally before submission."

Important limitations:

- browser APIs can change
- websites can change their UI
- unknown sensitive formats may be missed
- users can disable protection
- malware on the host can potentially access local data
- screenshots/OCR paths may bypass text interception
- external providers may receive sanitized content and metadata
- a compromised browser environment can undermine the protection layer

---

# 40. MVP

The first version should NOT attempt to solve everything.

Build:

```text
MVP v0.1
```

### Features

1. Chrome/Edge extension
2. ChatGPT support
3. Claude support
4. Gemini support
5. Aadhaar-like detector
6. PAN detector
7. Email detector
8. Phone detector
9. API-key detector
10. Local tokenization
11. HMAC-based deterministic tokens
12. Encrypted local mapping
13. Popup showing detected data types
14. Final outbound scan
15. No cloud backend

---

# 41. MVP User Flow

```text
User opens ChatGPT
        ↓
Types prompt
        ↓
CipherLayer detects:
PAN + phone number
        ↓
Local transformation
        ↓
"My PAN is <PAN_01>
and my phone is <PHONE_01>."
        ↓
Final scan
        ↓
ChatGPT receives sanitized prompt
```

---

# 42. Phase 2

Add:

```text
Clipboard interception
Synthetic replacement
Custom rules
Audit dashboard
Provider-specific policies
Entity pseudonymization
Encrypted SQLite vault
```

---

# 43. Phase 3

Add:

```text
Local proxy
Rust security engine
Local LLM classification
Document scanning
PDF/DOCX protection
Image OCR protection
Developer CLI
IDE integration
```

---

# 44. Phase 4

Potential integrations:

```text
VS Code
JetBrains IDEs
Slack
Discord
Email clients
Terminal
Postman
Git clients
```

The same privacy engine could protect sensitive information before it reaches:

```text
AI assistants
cloud APIs
developer tools
collaboration platforms
```

---

# 45. CLI

Eventually:

```bash
cipherlayer scan prompt.txt
```

Output:

```text
3 sensitive values detected.

PAN          → TOKENIZED
API_KEY      → BLOCKED
EMAIL        → TOKENIZED
```

Or:

```bash
echo "My PAN is ABCDE1234F" | cipherlayer sanitize
```

Output:

```text
My PAN is <PAN_01>
```

---

# 46. API

A local API could expose:

```http
POST /sanitize
```

Request:

```json
{
  "text": "My PAN is ABCDE1234F"
}
```

Response:

```json
{
  "sanitized_text": "My PAN is <PAN_01>",
  "detections": [
    {
      "type": "PAN",
      "token": "<PAN_01>"
    }
  ]
}
```

The API must be bound to localhost and protected against unauthorized local applications where appropriate.

---

# 47. Developer SDK

Eventually:

```python
from cipherlayer import sanitize

result = sanitize(
    "My API key is sk_example..."
)

print(result.text)
```

Output:

```text
My API key is <API_KEY_01>
```

---

# 48. Testing Strategy

## Unit Tests

Test every detector.

```text
valid-looking input
invalid input
fake input
edge cases
Unicode
spaces
hyphens
punctuation
```

---

## Adversarial Tests

Try to bypass detection:

```text
A B C D E 1 2 3 4 F
ABCDE-1234-F
ABC\nDE1234F
ABCDЕ1234F
```

including Unicode lookalikes and inserted whitespace.

---

## Regression Tests

Every discovered bypass becomes a permanent test.

---

# 49. Security Testing

Test:

```text
memory dumps
local database theft
log inspection
browser permission abuse
extension messaging
DOM manipulation
race conditions
clipboard races
prompt submission races
```

---

# 50. Performance Goals

Detection should feel invisible.

Target:

```text
< 10 ms
```

for ordinary short prompts on a typical modern machine.

Large documents may use asynchronous processing.

Never make the user wait unnecessarily for an external model to classify a simple regex pattern.

---

# 51. Privacy Principles

CipherLayer should follow:

### Data minimization

Store as little as possible.

### Local processing

Prefer local computation.

### Least privilege

Request the minimum browser permissions.

### Transparency

Tell users what was detected and transformed.

### User control

Allow configuration.

### Fail closed for secrets

Do not silently transmit protected secrets.

### No telemetry by default

Do not collect user prompts.

---

# 52. UX Philosophy

The user should barely notice CipherLayer.

Normal interaction:

```text
Copy
Paste
Send
```

Protection happens automatically.

If intervention is necessary:

```text
🔒 2 sensitive values protected

PAN → <PAN_01>
API key → <API_KEY_01>
```

No giant warning screens for every phone number.

---

# 53. Visual Concept

Possible UI:

```text
┌───────────────────────────────┐
│        CIPHERLAYER            │
│                               │
│  ● Protection Active          │
│                               │
│  Protected Today              │
│  ─────────────────────────    │
│  PAN                  4       │
│  API Keys             2       │
│  Phone                7       │
│  Email               12       │
│                               │
│  Mode                         │
│  ● Balanced                  │
│                               │
│  [Open Security Center]      │
└───────────────────────────────┘
```

---

# 54. Unique Differentiator

The strongest idea is not merely:

> "Detect PII."

Many tools can do that.

The differentiator should be:

> **Make external AI useful without requiring the external AI to receive the original private data.**

The combination is:

```text
Detection
+
Local pseudonymization
+
Consistent identity
+
Encrypted mapping
+
Provider-independent interception
+
Final outbound verification
```

---

# 55. Example

User writes:

```text
My friend Rahul's PAN is ABCDE1234F.
His phone number is 9876543210.

Write a professional message asking him to update his details.
```

CipherLayer transforms locally:

```text
My friend <PERSON_01>'s PAN is <PAN_01>.
His phone number is <PHONE_01>.

Write a professional message asking him to update his details.
```

The AI can still perform the task.

It does not need the original identifiers.

---

# 56. Another Example — API Key

User:

```text
Why is this API request failing?

Authorization: Bearer eyJhbGciOi...
```

CipherLayer:

```text
Why is this API request failing?

Authorization: Bearer <JWT_01>
```

The AI can explain the request structure without seeing the real token.

---

# 57. Another Example — Database URL

Original:

```text
postgresql://admin:password@192.168.1.10:5432/customerdb
```

Sanitized:

```text
postgresql://<DB_USER>:<DB_PASSWORD>@<PRIVATE_IP>:5432/customerdb
```

This is particularly useful for developers debugging with AI.

---

# 58. Privacy Boundary

The most important boundary is:

```text
                TRUSTED
────────────────────────────────
User
Operating System
CipherLayer
Local Vault
Local Detection Engine

                UNTRUSTED
────────────────────────────────
External AI
External web pages
Third-party cloud systems
```

The user decides which information crosses the boundary.

---

# 59. Project Positioning

CipherLayer can be positioned as:

> **A privacy firewall for generative AI.**

Not a chatbot.

Not another AI model.

Not a cloud DLP platform.

It is a local security layer between:

```text
YOU
  ↓
CIPHERLAYER
  ↓
AI
```

---

# 60. Research Potential

Possible research topics:

- Privacy-preserving LLM interaction
- Local PII detection
- Deterministic pseudonymization
- Secret detection
- Prompt privacy
- Browser-level data-loss prevention
- Human-in-the-loop privacy systems
- Local-first security architecture
- Context-preserving anonymization
- Synthetic identity generation
- Secure token mapping
- AI data governance

Potential paper direction:

> **"Context-Preserving Local Pseudonymization for Privacy-Safe Interaction with External Generative AI Systems"**

---

# 61. Future Research Idea

A particularly interesting problem:

> How much context can be preserved after sensitive-data transformation without revealing the original information?

Example:

```text
Original:
Rahul's PAN is ABCDE1234F.

Sanitized:
<Person_01>'s PAN is <PAN_01>.
```

The AI retains:

- entity relationship
- identifier type
- sentence structure
- context

while losing:

- actual identity
- actual identifier

This can be measured experimentally.

---

# 62. Success Criteria

CipherLayer is successful if:

### Privacy

Raw protected values do not leave the machine.

### Utility

AI responses remain useful.

### Consistency

The same entity can remain consistent.

### Performance

Transformation is nearly invisible.

### Security

Local mappings are encrypted.

### Transparency

Users understand what happened.

### Extensibility

New detectors can be added without rewriting the engine.

---

# 63. Non-Goals

CipherLayer should NOT attempt to:

- guarantee absolute privacy
- replace antivirus software
- replace endpoint security
- inspect encrypted traffic indiscriminately
- upload user data to a central server
- determine with certainty whether an identifier belongs to a real person
- claim that external AI providers cannot store sanitized content
- automatically deanonymize every AI response

---

# 64. Recommended Development Order

```text
Step 1
Core detector

Step 2
Sanitization engine

Step 3
HMAC deterministic tokenization

Step 4
Encrypted local vault

Step 5
Chrome/Edge extension

Step 6
ChatGPT adapter

Step 7
Claude adapter

Step 8
Gemini adapter

Step 9
Final outbound scan

Step 10
Clipboard protection

Step 11
Dashboard

Step 12
Custom rules

Step 13
Synthetic replacement

Step 14
Local proxy

Step 15
Rust security engine
```

---

# 65. Final Architecture

The intended final system:

```text
                         ┌─────────────────┐
                         │      USER       │
                         └────────┬────────┘
                                  │
                           Type / Paste
                                  │
                                  ▼
                    ┌─────────────────────────┐
                    │      CIPHERLAYER        │
                    │                         │
                    │  Detection Engine       │
                    │  Classification         │
                    │  Policy Engine           │
                    │  Pseudonymizer           │
                    │  Synthetic Generator     │
                    │  Final Leak Scanner      │
                    └────────────┬────────────┘
                                 │
                     ┌───────────▼───────────┐
                     │    Encrypted Vault    │
                     │       LOCAL ONLY      │
                     └───────────────────────┘
                                 │
                                 ▼
                    ┌─────────────────────────┐
                    │    Sanitized Prompt     │
                    └────────────┬────────────┘
                                 │
                 ┌───────────────┼────────────────┐
                 ▼               ▼                ▼
             ChatGPT          Claude           Gemini
```

---

# 66. One-Line Definition

> **CipherLayer is a local-first privacy firewall that detects sensitive-looking information and transforms it before it reaches external generative AI systems, while preserving enough context for the AI to remain useful.**

---

# 67. Tagline Ideas

Primary:

> **Your data. Your machine. Your boundary.**

Alternative:

> **Let AI see the context, not the secret.**

Alternative:

> **Think with AI. Keep your secrets local.**

Alternative:

> **Privacy before the prompt.**

---

# 68. First Prototype Goal

Do not start with the entire architecture.

Build this first:

```text
Chrome Extension
       ↓
Detect:
  PAN
  Aadhaar-like number
  Phone
  Email
  API key
       ↓
Replace locally
       ↓
Show sanitized text
       ↓
Send to ChatGPT
```

Once that works reliably, build the encrypted mapping layer.

Then add Claude and Gemini.

Then build the local proxy.

Then harden the system.

---

# 69. Golden Rule

```text
IF DATA IS SENSITIVE OR LOOKS SENSITIVE
AND THE DESTINATION IS EXTERNAL
THEN

    TRANSFORM LOCALLY

BEFORE

    TRANSMISSION
```

**The privacy boundary exists before the network boundary.**
