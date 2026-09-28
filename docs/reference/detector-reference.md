# Detector reference

What the detector recognizes, how it decides, and where it is wrong. Source: `src/core/detector/`. Behavior notes marked **(measured)** come from running the real detector on the quoted input; everything else is read from the code.

Related: [architecture overview](../architecture/overview.md), [data flow](../architecture/data-flow.md), [configuration reference](configuration-reference.md#detection-srccoredetector), [testing](../development/testing.md), [security limitations](../security/security-limitations.md#detection-limits), [assessment](../security/pentest-report.md).

## How detection works

`detect(text)` in `detector/index.ts` returns a list of non-overlapping detections. Steps:

1. **Normalize for matching.** The text is decomposed (NFKD); invisible and combining characters (zero-width, soft hyphen, bidi marks, control characters, accents) are dropped; Cyrillic and Greek look-alike letters are folded to Latin; native-script digits (Arabic-Indic, Persian, Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam) are folded to `0–9`. A per-character map records where each normalized character came from, so the reported value and offsets always refer to the **original** text, including invisible characters inside the value.
2. **Run every pattern** in `patterns.ts` against the normalized text. Each match is checked by the pattern's own rules (see the table), and by whether a cue word from its list appears within 30 characters (`CONTEXT_WINDOW`) either side. A cue after the value counts as twice as far as one before it.
3. **Add entropy candidates**: a run of 20 or more `[A-Za-z0-9_-]` characters with Shannon entropy of at least 3.2 bits per character, and an API-key cue (`api key`, `apikey`, `token`, `secret`, `credential`, `bearer`, `authorization`) nearby, becomes an `API_KEY` candidate.
4. **Score.** Signals are summed and capped at 1: pattern 0.8, context 0.15, checksum 0.05, entropy 0.5. HIGH is at least 0.8, MEDIUM at least 0.5, otherwise LOW. Checksums: Luhn for card numbers; Verhoeff for 12-digit Aadhaar numbers.
5. **Resolve overlaps.** Candidates are ranked by score, then length, then distance to the nearest cue; the best is kept and anything overlapping it is dropped. Placeholders already in the text (`<TYPE_xxxxxxxx>`) are never re-detected, nor is anything overlapping one.
6. The remaining detections are returned in order.

**The confidence level does not decide what is replaced.** Every detection, whatever its level, is replaced. The level is used in exactly one place: the **final scan** (`content/finalScan.ts`) re-runs detection on the already-sanitized text and blocks the send only if a **HIGH** detection is still found (MEDIUM and LOW findings there are ignored, because an ordinary word or placeholder suffix can coincidentally match a loose pattern). Whether a value is real is never checked (a made-up Aadhaar is treated like a real one).

All patterns are linear-time (bounded quantifiers); this was measured, see [testing](../development/testing.md#performance-measurements).

## Data types

Fourteen types (`DATA_TYPES` in `types.ts`).

| Type | What matches | Cue required? | Checksum | Value used for the placeholder |
|---|---|---|---|---|
| `AADHAAR` | 12 digits, optionally in groups of four separated by space, hyphen or dot (up to three separator characters); or, **with** an Aadhaar cue (`aadhaar`, `aadhar`, `adhaar`, `adhar`, `aadhr`, `uidai`, `आधार`), a run of 8–16 digits | No for 12 digits; **yes** for the looser 8–16 form | Verhoeff (adds 0.05 when valid; not needed) | Digits only |
| `PAN` | Five letters, four digits, one letter, with up to two separator characters (space, hyphen, underscore, dot, slash) allowed between any two characters; case-insensitive | No | None | Whitespace and hyphens removed, upper-cased (see [limits](#known-limits)) |
| `PHONE` | Indian mobile: optional `+91` or leading `0`, then `6`–`9` and nine more digits, with an optional single separator between digits; or any `+CC` number of 8–15 digits | No | None | Whitespace and hyphens removed, leading `+91` or `0` removed |
| `EMAIL` | `local@domain.tld` within RFC 5321 length limits (local part 64, domain 255) | No | None | Lower-cased, invisible characters removed |
| `API_KEY` | Prefixed keys: `sk-ant-`, `sk-proj-`, `sk-` (OpenAI legacy), `sk_live_`, `sk_test_`, `ghp_/gho_/ghu_/ghs_/ghr_`, `github_pat_`, `AKIA` (AWS), `xox[baprs]-` (Slack), `AIza` (Google), `glpat-` (GitLab), `npm_`, JWTs (three base64url parts), PEM private-key blocks (or just the header line); plus the entropy fallback above | No for prefixed forms; **yes** for the entropy fallback | None | Unchanged, byte for byte |
| `BANK_ACCOUNT` | 9–18 digits, optionally spaced or hyphenated | **Yes** (`account number`, `account no`, `account #`, `account`, `a/c`, `acct`, `acc no`, `acc. no`, `ifsc`, `savings`, `खाता`) | None | Digits only |
| `CREDIT_CARD` | 13–19 digits with optional spaces or hyphens | No, but accepted only if a card cue is nearby, **or** the digits pass Luhn, **or** the grouping is 4-4-4-x or 4-6-5 | Luhn (adds 0.05) | Digits only |
| `SSN` | US format `123-45-6789` (space or hyphen; area 000, 666 and 9xx and group 00 / serial 0000 rejected); or nine bare digits | Grouped: no. **Bare: yes** (`ssn`, `social security`, `social sec`, `ss#`, `ss #`) | None | Digits only |
| `PASSPORT` | One or two letters plus 6–9 digits (e.g. `K1234567`), or nine digits | **Yes** (`passport`, `पासपोर्ट`) | None | Whitespace and hyphens removed, upper-cased |
| `UPI_ID` | `name@handle`. Known bank and app handles (`ybl`, `oksbi`, `okhdfcbank`, `paytm`, `upi`; 59 handles in all, listed in `patterns.ts`) match alone; any other `name@word` (no dot) | Known handles: no. **Other: yes** (`upi`, `vpa`, `gpay`, `google pay`, `phonepe`, `paytm`, `bhim`) | None | Lower-cased |
| `IP_ADDRESS` | IPv4 (four 0–255 octets); full eight-group IPv6; `::` shorthand IPv6 | IPv4: **yes**, unless it is a private range (10/8, 172.16/12, 192.168/16). IPv6 full: no. IPv6 shorthand: **yes**. Cues: `ip address`, `ipaddr`, `ipv4`, `ipv6`, `ip:`, `ip=`, `ip is`, ` ip `, `server`, `host`, `ssh `, `ping `, `gateway`, `vpn`, `subnet`, `dns`, `firewall`, `router`, `port ` | None | Lower-cased |
| `PASSWORD` | A label, a `:` or `=` (or `is`/`are`/`was`/`will be`), then a value of 3–64 non-space characters. Labels: `password`, `passwd`, `pwd`, `passcode`, `pass word`, `pin` (not `pin code`), `otp`, `one-time password/code/pin`, `secret code`, `cvv`, `cvc`. Only the **value** is replaced | The label is the cue. With `is`, the value must look like a password (contain a digit, symbol, or an uppercase letter after the first). Repeated characters and placeholders (`none`, `null`, `required`, `hidden`, `secret`, `password`, `n/a`, …) are skipped | None | Unchanged, byte for byte |
| `PERSON_NAME` | The name after a cue: `my name is`, `myself`, `full/first/last/customer/patient/… name`, `account holder`, `beneficiary`, `nominee`, a line starting `name:`; `I'm` / `I am` + a capitalized name; a title (`Mr`, `Mrs`, `Ms`, `Miss`, `Dr`, `Prof`, `Shri`, `Smt`, `Sri`, `Kumari`) + capitalized name; `my` + a relation (`wife`, `husband`, `mother`, `friend`, `boss`, …) + capitalized name. Function words and a list of non-name words end or reject a capture | **Always** (the cue is the detection) | None | Lower-cased, punctuation removed, spaces collapsed |
| `ADDRESS` | The text after `address`, `residing at`, `resides at`, `resident of`, `live(s)/living/stay(ing) at`, `located at`, `situated at`; a street line (`12 MG Road`: a number, up to six words, then a street word such as `road`, `street`, `lane`, `nagar`, `colony`, `sector`, `apartments`, `avenue`, `highway`, `boulevard`); a six-digit PIN with a cue (`pin code`, `pincode`, `pin:`, `pin no`, `postal code`, `zip`); a five-digit US ZIP or ZIP+4 (`12345-6789`) with a cue (`zip`, `zipcode`, `zip code`, `postal code`) | Labelled and street forms: the phrase is the cue. PIN and ZIP: **yes** | None | Lower-cased, commas and dots removed, spaces collapsed |

Only the identifier types marked "digits only" or "removed" treat differently spelled forms of the same value as one value; see [vault and tokens](../cryptography/vault-and-tokens.md).

### Measured examples

Real output of `detect()` (level and score in brackets):

| Input | Result |
|---|---|
| `ABCDE1234F` | PAN [HIGH 0.80] |
| `123456789012` | AADHAAR [HIGH 0.80] (no checksum needed) |
| `9876543210` | PHONE [HIGH 0.80] |
| `4111111111111111` | CREDIT_CARD [HIGH 0.85] (Luhn valid) |
| `1234 5678 9012 3456` | CREDIT_CARD [HIGH 0.80] (grouping) |
| `12345678901234567` (17 digits, no cue, fails Luhn, not grouped) | nothing |
| `my ssn is 123456789` | SSN [HIGH 0.95] |
| `123-45-6789` | SSN [HIGH 0.80] |
| `K1234567` | nothing |
| `my passport is K1234567` | PASSPORT [HIGH 0.95] |
| `rahul@okhdfcbank` | UPI_ID [HIGH 0.80] |
| `rahul@example.com` | EMAIL [HIGH 0.80] |
| `192.168.1.5` | IP_ADDRESS [HIGH 0.80] |
| `8.8.8.8`, `version 1.2.3.4` | nothing |
| `the server 8.8.8.8 is down` | IP_ADDRESS [HIGH 0.95] |
| `password: Tr0ub4dor&3` | PASSWORD [HIGH 0.80], value `Tr0ub4dor&3` |
| `my password is hunter2` | PASSWORD [HIGH 0.80], value `hunter2` |
| `my password is required` | nothing |
| `my name is Rahul Verma` | PERSON_NAME [HIGH 0.80], value `Rahul Verma` |
| `Rahul called yesterday`, `I'm tired` | nothing |
| `I live at 12 MG Road, Pune 411001` | ADDRESS [HIGH 0.80] |
| `the pin code is 411001` | ADDRESS [HIGH 0.95], value `411001` |
| `AKIAIOSFODNN7EXAMPLE` | API_KEY [HIGH 0.80] |
| `api key: aB3dE5gH7jK9mN1pQ3sT5vW7` | API_KEY [MEDIUM 0.65] (entropy fallback) |

## Known limits

The complete list of misses is in [security limitations](../security/security-limitations.md#detection-limits); the ones specific to the detector's rules:

- **Names, addresses and passwords come only from cues.** A bare `Rahul`, a bare street, a lower-case one-word value after `my password is` with no digit or symbol are not detected. There is no name-recognition model.
- **Bare ambiguous numbers are not detected**: nine digits (SSN), `K1234567` (passport), a public IP address, a 9–18-digit account number with no bank cue, a non-Luhn 16-digit number that is not grouped.
- **Over-protection happens.** **(Measured)** `hello 1234 a` is read as a PAN, because the pattern allows spaces between any two characters and the shape "five letters, four digits, one letter" occurs in ordinary text. Any 10-digit number beginning with 6–9 is treated as a phone number, including an order number (`order 9876543210 shipped`). A capitalized word after `I'm` or `my wife` can be taken for a name. Any 12-digit run is treated as an Aadhaar number. Placeholders in place of ordinary words can change the AI's answer.
- **Different spellings of one PAN can get different placeholders.** **(Measured)** The detector accepts `_`, `.` and `/` between PAN characters, but the value normalization for the placeholder removes only whitespace and hyphens. `ABCDE1234F` and `ABCDE 1234 F` give the same placeholder; `ABCDE_1234_F` and `ABCDE.1234.F` give different ones. All are still protected; only the linkage differs.
- **Encodings are not decoded**: base64, hex, reversed or spelled-out digits, values split across two messages, `[at]`/`[dot]` spellings.
- **Only the listed types exist.** Driving licence numbers, database URLs, dates of birth, medical identifiers and others are not detected.
- **The level barely matters.** Nothing warns on MEDIUM or ignores LOW; only the final scan looks at it (HIGH blocks).
- **Real-world accuracy has not been measured.** The test corpus is synthetic: 238 detector tests, plus a 110-case evasion matrix (86 covered, 0 partial, 24 missed). Precision and recall on real messages: *Not yet evaluated.*

## Adding or changing a type

1. Add the name to `DATA_TYPES` in `types.ts`.
2. Add one or more `PatternSpec` entries to `patterns.ts` (keep quantifiers bounded).
3. Add a case to `normalizeValue` in `tokenizer/normalizeValue.ts` (the compiler enforces this).
4. Add tests to `src/core/detector/`, an evasion row to `pentest/detector-evasion.test.ts`, and update this page and the [changelog](../changelog.md). See the [development workflow](../development/development-workflow.md).
