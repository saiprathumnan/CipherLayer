# Security limitations

What CipherLayer does **not** protect against, and where it is weaker than it may appear. Read this before relying on it. Items marked *Not yet evaluated* have not been examined.

Related: [security model](security-model.md), [threat model](threat-model.md), [assessment and risk matrix](pentest-report.md), [detector reference](../reference/detector-reference.md), [cryptographic considerations](../cryptography/cryptographic-considerations.md).

## A hostile page can read the text box

The site's own code and any script on the page run in the same JavaScript world as CipherLayer's page-world script. They can read what you type before you send it, and can read the request before CipherLayer rewrites it. **CipherLayer does not defend against a malicious or compromised site, third-party script or other extension.** This is inherent to intercepting inside the page. Defending against it would need a separate input the page never sees, or a program outside the browser; neither exists. (Assessment item F-15, accepted.)

## Coverage gaps

Only the **prompt request** of each supported site is intercepted (see the [adapter interface](../api/adapter-interface.md)).

- **Not covered:** file uploads, images and screenshots, voice mode, and request types other than the prompt, including edit, regenerate, retry, feedback and memory features, Claude's other endpoints, Gemini's non-chat modes, and ChatGPT's logged-out flow (which uses a different path that has not been verified). (F-17, open, High.)
- Dictating into the text box is covered once it becomes text. Live voice conversations send audio and cannot be sanitized.
- **A site can change its request format or move the prompt to another path at any time.** A changed layout on the known prompt path is blocked (fail closed); a prompt on a new path is simply not intercepted. There is no monitoring that tells you.
- Sites other than the four supported ones are untouched.
- Only Chrome 153 on Windows was used. Other browsers and versions: *Not yet evaluated*.

## Detection limits

- **Names, addresses and passwords are found only from cues** ("my name is", "I'm", "Dr.", "I live at", "address:", "password:", "my pin is"). A bare name such as "Rahul called yesterday", a bare street or city, and an all-lowercase word in a "my password is …" sentence are not detected. There is no name-recognition model. (F-05 residual.)
- Ambiguous shapes need a cue: a bare nine-digit number is not an SSN, a bare `K1234567` is not a passport, a bare public IP address is not detected (private-range addresses are), a bare 16-digit non-Luhn number is not a card.
- Types with no detector: driving licence, database URLs, and anything not in the [14 types](../reference/detector-reference.md).
- Deliberate encodings are not decoded: base64, hex, reversed text, digits spelled out, values split across two messages, `[at]`/`[dot]` email spellings. (F-04 residual.)
- The detector can also **over-protect**: a capitalized word after "I'm" or "my wife" can be taken for a name. Placeholders in place of ordinary words can change the AI's answer.
- Measured on a 110-case matrix: 86 covered, 0 partial, 24 missed (all 24 are the cases above). Real-world coverage is *Not yet evaluated*.

## Private channel startup race

The two content scripts talk over a private channel created at startup. A hostile script that runs **before** the content scripts, and is already listening on `window` when the handshake port is posted, could take that port. Chrome runs `document_start` content scripts ahead of page scripts, but the build tool's loader imports the real code with an asynchronous `import()`, so the ordering is not absolute. The likelihood is judged low; the impact would be high. (F-01 residual.)

## Key and data at rest

- The AES and HMAC keys are non-extractable **only against script export**. They are stored in the browser profile's IndexedDB. Whether their bytes can be read from the profile's files on disk was **not tested** (the offline recovery attempt was deliberately not made). Assume someone with read access to the profile may be able to use or copy the key material. (F-07.)
- Mitigation by design: with default settings **no ciphertext or original is stored**, so a stolen key protects nothing stored. The HMAC key always exists. With it, someone can compute the placeholder for any guessed value.
- If reverse mapping is enabled, encrypted originals are stored; their protection depends on the AES key above and on AES-GCM with no associated data (see [cryptographic considerations](../cryptography/cryptographic-considerations.md)). Reverse mapping is unused and has no interface today.
- There is no key rotation, expiry, revocation or backup. Clearing the extension's data destroys the keys and changes all future placeholders.
- Metadata in stored entries (type, creation time, suffix, fingerprint) is plaintext.

## Linkage and metadata

- **The same value always gets the same placeholder, in every conversation** on an installation. A provider can link conversations that mention the same identifier and can tell that two mentions in one chat are the same value. Placeholders from different installations do not match. (F-14, by design; a per-chat salt is not implemented.)
- Everything that is not detected is sent as written: names not caught, the rest of the sentences, timing, the account, the IP address of the connection.
- CipherLayer's daily counter reveals to anyone reading the profile which kinds of data were protected and how many, not what they were.

## A site can tell CipherLayer is installed

Five extension files are web-accessible to the four sites at a fixed address, the patched `fetch` and `XMLHttpRequest` differ from the native functions, and an overlay element appears after the first protection. A per-session address option was tried and breaks the build tool's loader. (F-12, open.)

## Workers

Web Workers run in a different JavaScript scope that content scripts cannot reach. A request sent from a worker would not be intercepted. No supported site was observed doing this for prompts. (F-11 residual.)

## Large pastes

Each distinct value is its own message round trip to the background worker (they are sent concurrently, and identical values share one). A paste with tens of thousands of *different* values can exceed the 3-second sanitize timeout and is then blocked with a banner (fail closed). Input over 1,000,000 characters is blocked outright. The end-to-end time was not measured. (F-18.)

## The on-screen message

After sending, CipherLayer rewrites the raw values in your message bubble to placeholders. This is cosmetic. It replaces whole values only, so a page-local, visually hidden label that some sites add to the bubble (Gemini's "You said …" text repeats the first characters of the message) can keep a short raw prefix. Nothing sent is affected.

## The user

- The banner's "Send unprotected" sends the original, by design. Habitually clicking through removes protection.
- The message and toast show *what kinds* of data were protected; they do not show the values.

## Endpoint compromise

If the computer, the browser, the browser profile or Chrome is compromised, CipherLayer offers no protection. A malicious extension with permission to read the same pages can read the text before CipherLayer sees it.

## Dependencies and build

- 7 direct development dependencies, 126 locked packages, none at runtime. `npm audit`: 0 findings on 2026-09-24. The build uses the CRXJS Vite plugin (2.7.1) and Vite 6.4.3.
- The build is not signed or reproducible, there is no CI, and the extension is loaded unpacked. Integrity of `dist/` depends on the developer's machine. (T12.)
- Scanning is manual (`npm audit`); no automated dependency or static analysis exists.

## Side channels and other unevaluated areas

*Not yet evaluated:* timing or cache side channels in token derivation, behavior when a profile is copied between machines, memory remnants of raw values in the JavaScript heap, resistance of tokens to offline guessing when the HMAC key is known, behavior under browser extension conflicts.

## An unexplained observation

In one live run on Gemini in which a blocked send was deliberately overridden, **two** prompt requests reached the test's network guard where one was expected. It did not recur in three later runs, each of which showed exactly one request, sent through the interceptor. The cause was not identified. If a prompt request is ever seen whose call stack does not include the page-world script, treat it as an interception bypass and investigate. (Not assigned an assessment ID.)

## Logging

The console shows the build stamp, host name and error objects. Error objects could in principle carry a snippet of input (some JavaScript engines include one in JSON parse errors); no unguarded JSON parse of user text exists in shipped code, so no leak is known. (F-19.)

## Independent review

None. The security assessment was done by the team that wrote the code.
