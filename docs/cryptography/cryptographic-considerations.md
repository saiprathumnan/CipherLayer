# Cryptographic considerations

Limits of the cryptography, trade-offs, and what has not been checked. Read this next to the [security limitations](../security/security-limitations.md).

Related: [overview](cryptographic-overview.md), [primitives](primitives.md), [key management](key-management.md), [vault and tokens](vault-and-tokens.md), [threat model](../security/threat-model.md).

## Independent review

The construction has **not** been reviewed by anyone outside the project. It was assessed by the team that wrote it ([assessment](../security/pentest-report.md)). Nothing here is formally verified.

## Considerations

| # | Consideration | Effect | Status |
|---|---|---|---|
| 1 | **Non-extractable is not disk-secret.** Keys are stored in the profile's IndexedDB; the flag only stops script export | Someone who can read the profile can obtain the key material | Not tested offline. Mitigated by design: nothing encrypted is stored by default |
| 2 | **32-bit token suffix** | Two different values of one type collide with 50% probability at about 77,000 values (measured median 47,067). In default mode this only makes two placeholders identical | Documented; vault resolves collisions when it stores (tested) |
| 3 | **Tokens are deterministic** across conversations | A provider can link chats that mention the same identifier | By design; the design trade-off is consistency. A per-chat salt is not implemented ([future work](../research/future-work.md)) |
| 4 | **Guessing attack given the HMAC key.** Low-entropy values (a 10-digit phone, a 4-digit PIN) can be tried against a token by anyone holding the key | With the key, a token narrows the candidates but with a 32-bit suffix many values match; without the key nothing is learned | Not evaluated quantitatively |
| 5 | **No associated data in AES-GCM** | The type and suffix are not bound to a ciphertext, so someone able to write extension storage could swap two entries and a lookup would return the other's plaintext | Only relevant when reverse mapping is on and an attacker can write storage. Not evaluated further |
| 6 | **Plaintext metadata** in each entry (`type`, `createdAt`, the suffix in the key name, and `fp`) | Reveals that a value of a given type was protected and when. `fp` is a keyed hash, useless without the key | Documented |
| 7 | **No key rotation, expiry, revocation or backup** | A compromised key stays valid until the extension data is removed | Not implemented |
| 8 | **Random-IV limit.** NIST SP 800-38D limits random-IV use per key | Not a practical concern at this scale; not enforced | Documented |
| 9 | **The browser is the crypto implementation.** CipherLayer trusts Chrome's Web Crypto and random number generator | Any flaw there applies | Not evaluated |
| 10 | **Side channels.** Timing and cache behavior of the HMAC/AES calls | Not considered | Not yet evaluated |
| 11 | **Detector output is not authenticated.** The sanitizer trusts `detect()`; a value the detector misses is sent in clear | This is a coverage limit, not a crypto flaw, but it dominates real-world protection | See [detector reference](../reference/detector-reference.md#known-limits) |

## What the cryptography does not protect

- Values the detector does not recognize.
- The text before it is sent (the page can read the text box; see [threat model](../security/threat-model.md)).
- The conversation after it has been sent; the provider still has the placeholders and everything else you wrote.
- Anything if the browser profile or the operating system account is compromised.

## Design consequences

The main mitigation for consideration 1 is data minimization: with reverse mapping off, only the HMAC key exists and no ciphertext or original is written. That is why reverse mapping is opt-in and off by default. See [design rationale](../research/design-rationale.md).
