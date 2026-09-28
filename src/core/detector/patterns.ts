import type { DataType } from "./types";
import { luhnIsValid } from "./checksum";

export interface PatternSpec {
  type: DataType;
  /** Matched against the normalized text; may contain capture groups. */
  regex: RegExp;
  /**
   * Keywords (matched case-insensitively — the detector lowercases the text,
   * so list them lowercase) that, found within CONTEXT_WINDOW chars, boost
   * confidence (§8.2).
   */
  contextKeywords: string[];
  /**
   * The bare shape is too ambiguous to protect on its own (a 9-18 digit run
   * is also an order ID, a timestamp, an invoice number...), so it only
   * counts as a candidate when a context keyword is nearby. The §7
   * "looks sensitive → protect it" rule still holds: this gates on what the
   * text *says it is*, never on whether the value is real.
   */
  requireContext?: boolean;
  /** Extra check on the matched text (e.g. digit count) that a regex can't express cleanly. */
  validate?: (matched: string) => boolean;
  /**
   * Final say on a candidate that already passed `validate`/`requireContext`:
   * receives the matched (normalized) text and whether a context keyword is
   * nearby. Used where the rule is "context OR a checksum", which neither
   * flag above can express.
   */
  acceptIf?: (matched: string, hasContext: boolean) => boolean;
  /**
   * For cue-based patterns ("my name is X", "password: X"): the regex matches
   * the cue AND the value, but only this capture group is the sensitive part
   * and only it is reported and replaced — the cue text is left alone. The
   * regex must carry the `d` flag so the group's position is available.
   * `validate`/`acceptIf` then see the captured value, not the whole match.
   */
  valueGroup?: number;
}

export const CONTEXT_WINDOW = 30;

const digitCount = (s: string): number => s.replace(/\D/g, "").length;

// Every pattern below must stay LINEAR in the input: quantifiers are bounded,
// and no nested quantifier can backtrack over the same characters twice.
// pentest/detector-dos.test.ts measures this; an unbounded `[...]+@` local part
// took 4.5 s on 64 000 characters before it was bounded.

// PAN: 5 letters + 4 digits + 1 letter. Up to two separator characters
// (space, hyphen, underscore, dot, slash) are tolerated between any two
// characters to catch the adversarial cases named in CipherLayer.md §48
// ("A B C D E 1 2 3 4 F", "ABCDE-1234-F") and the sloppy ones people paste.
// The `i` flag means "PAN", "Pan" and "pan"-style casing all match;
// normalizeValue upper-cases before tokenizing so they all map to one token.
const PAN_SEP = "[\\s\\-_./]{0,2}";
const PAN_REGEX = new RegExp(
  `\\b[A-Z]${PAN_SEP}[A-Z]${PAN_SEP}[A-Z]${PAN_SEP}[A-Z]${PAN_SEP}[A-Z]${PAN_SEP}[0-9]${PAN_SEP}[0-9]${PAN_SEP}[0-9]${PAN_SEP}[0-9]${PAN_SEP}[A-Z]\\b`,
  "gi"
);

// Aadhaar: 12 digits, conventionally grouped 4-4-4 ("1234 5678 9012").
// Real UIDAI numbers never start with 0 or 1 — but §7 says protection must
// never depend on a value being real, and people test with (and paste) fake
// numbers like 1234 5678 9012. So any leading digit matches. Groups may be
// separated by space, hyphen or dot, including spaced-out forms like
// "1234 - 5678 - 9012". (No lookarounds against neighbouring digits: two
// ungrouped numbers separated by a space, "123456789012 234567890123", must
// both still match. A grouped card number that this pattern would otherwise
// nibble 12 digits out of is claimed by the longer CREDIT_CARD match instead.)
const AADHAAR_REGEX = /\b\d{4}[\s.-]{0,3}\d{4}[\s.-]{0,3}\d{4}\b/g;

// Every spelling people actually type, plus the Hindi word. Case doesn't
// matter (text is lowercased before matching): Aadhaar, AADHAAR, Aadhar,
// aadhar, Adhar, ADHAAR... "uid" is kept out of the gating list below
// because as a bare substring it also matches "guide", "fluid", "build".
const AADHAAR_NAME_KEYWORDS = ["aadhaar", "aadhar", "adhaar", "adhar", "aadhr", "uidai", "आधार"];
const AADHAAR_KEYWORDS = [...AADHAAR_NAME_KEYWORDS, "uid"];

// Context-gated Aadhaar: the spec's own example is a 10-digit "Aadhaar
// number is 1234567890" — not 12 digits, so the strict pattern above can't
// see it. If an Aadhaar keyword is nearby, treat any 8-16 digit run as an
// Aadhaar-like value.
const AADHAAR_LOOSE_REGEX = /\b\d(?:[\s.-]{0,2}\d){7,15}\b/g;

// Bank account numbers: 9-18 digits in India (SBI 11, HDFC 14, ICICI 12...),
// sometimes grouped in fours. There's no fixed prefix or checksum, so a bare
// digit run can't be told apart from an order ID — hence requireContext.
const BANK_ACCOUNT_REGEX = /\b\d(?:[\s-]?\d){8,17}\b/g;
const BANK_ACCOUNT_KEYWORDS = [
  "account number",
  "account no",
  "account #",
  "account",
  "a/c",
  "acct",
  "acc no",
  "acc. no",
  "ifsc",
  "savings",
  "खाता"
];

// Payment cards: 13-19 digits, optionally grouped by spaces or hyphens. A bare
// digit run that long is also an order id or timestamp, so it is only accepted
// when it passes the Luhn check, OR a card keyword is nearby, OR it is written
// in the 4-4-4-4 / 4-6-5 grouping cards are printed in.
const CREDIT_CARD_REGEX = /(?<!\d)\d(?:[\s-]?\d){12,18}(?!\d)/g;
const CARD_GROUPING = /^(?:\d{4}([\s-])\d{4}\1\d{4}\1\d{1,7}|\d{4}([\s-])\d{6}\2\d{4,5})$/;
const CREDIT_CARD_KEYWORDS = ["card", "credit", "debit", "cvv", "cvc", "visa", "mastercard", "amex", "rupay", "expiry", "expires"];

// Indian mobile numbers: optional +91 (brackets tolerated) or a leading 0,
// leading digit 6-9, then ten digits with an optional single separator
// (space, hyphen, dot) between any two of them — "98765 43210", "9 8 7 6 …".
const PHONE_REGEX = /(?<!\d)(?:\(?\+91\)?[\s.-]?|0[\s.-]?)?[6-9](?:[\s.-]?\d){9}(?!\d)/g;
// Any other international number in "+CC …" form (E.164 is at most 15 digits).
const PHONE_INTL_REGEX = /(?<![\w+])\+\d{1,3}(?:[\s.-]?\d){7,12}(?!\d)/g;

// Bounded to the lengths RFC 5321 allows (64-character local part, 255-character
// domain): an unbounded local part is quadratic on a long run with no "@".
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}\b/g;

// Known provider prefixes. A generic high-entropy fallback (for keys that
// don't match any known prefix) lives in entropy.ts and is applied
// separately in index.ts, gated on nearby context — an un-prefixed random
// string with no surrounding "key"/"token"/"secret" context is too
// false-positive-prone to flag on entropy alone.
const API_KEY_REGEX = new RegExp(
  [
    /sk-ant-[A-Za-z0-9_-]{20,}/.source, // Anthropic
    /sk-proj-[A-Za-z0-9_-]{20,}/.source, // OpenAI (project keys)
    /sk-[A-Za-z0-9]{20,}/.source, // OpenAI (legacy)
    /sk_live_[A-Za-z0-9]{20,}/.source, // Stripe (live)
    /sk_test_[A-Za-z0-9]{20,}/.source, // Stripe (test)
    /gh[pousr]_[A-Za-z0-9]{36,}/.source, // GitHub (classic PAT / OAuth / user / server tokens)
    /github_pat_[A-Za-z0-9_]{22,}/.source, // GitHub (fine-grained PAT)
    /AKIA[0-9A-Z]{16}/.source, // AWS access key ID
    /xox[baprs]-[A-Za-z0-9-]{10,}/.source, // Slack
    /AIza[0-9A-Za-z_-]{35}/.source, // Google API key
    /glpat-[A-Za-z0-9_-]{20}/.source, // GitLab
    /npm_[A-Za-z0-9]{36}/.source, // npm
    /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/.source // JWT (three base64url segments)
  ].map((s) => `\\b${s}\\b`).join("|") +
    // PEM private key: the whole block if it is there, otherwise just the header line.
    "|-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----(?:[\\s\\S]{0,8192}?-----END [A-Z ]{0,30}PRIVATE KEY-----)?",
  "g"
);

// ---------------------------------------------------------------------------
// SSN, passport, UPI id, IP address, password, person name, address.
//
// The first four have a recognizable shape. Passwords, names and addresses do
// NOT: there is no regex for "a name". Those are detected from CUES — a phrase
// or label that says what follows ("my name is", "password:", "address:") —
// so a bare "Rahul" or a bare street with no cue is not detected. That is a
// deliberate precision/recall trade-off, documented in
// docs/security/security-limitations.md.
// ---------------------------------------------------------------------------

/** A CipherLayer placeholder must never be re-detected as a secret. */
const TOKEN_LIKE = /^<[A-Z][A-Z_]*_[0-9a-f]{8,64}>$/;
const notToken = (value: string): boolean => !TOKEN_LIKE.test(value);

// US Social Security number. Grouped (123-45-6789) is distinctive enough alone;
// nine bare digits are also a phone number, an order id, a timestamp — so those
// need an SSN keyword nearby. Area 000/666/9xx, group 00 and serial 0000 are invalid.
const SSN_GROUPED_REGEX = /(?<![\d-])(?!000|666|9\d\d)\d{3}[- ](?!00)\d{2}[- ](?!0000)\d{4}(?![\d-])/g;
const SSN_BARE_REGEX = /(?<!\d)(?!000|666|9\d\d)\d{3}(?!00)\d{2}(?!0000)\d{4}(?!\d)/g;
const SSN_KEYWORDS = ["ssn", "social security", "social sec", "ss#", "ss #"];

// Passport numbers: one or two letters then 6-9 digits (India: K1234567), or 9
// digits (US/UK). Far too generic without the word "passport" nearby.
const PASSPORT_REGEX = /\b(?:[A-Z]{1,2}\d{6,9}|\d{9})\b/gi;
const PASSPORT_KEYWORDS = ["passport", "पासपोर्ट"];

// UPI ids look like an email with no dot in the domain: name@handle. The known
// bank/app handles are recognizable alone; any other name@word needs a UPI cue.
const UPI_HANDLES = [
  "ybl", "ibl", "axl", "apl", "okhdfcbank", "oksbi", "okicici", "okaxis", "paytm", "upi", "sbi",
  "hdfcbank", "icici", "axisbank", "kotak", "pnb", "boi", "cnrb", "unionbank", "idfcbank", "yesbank",
  "indus", "rbl", "fbl", "ptaxis", "pthdfc", "ptyes", "ptsbi", "jio", "airtel", "postbank", "dbs",
  "freecharge", "ikwik", "abfspay", "waicici", "wahdfcbank", "waaxis", "wasbi", "okbizaxis",
  "aubank", "federal", "dlb", "cub", "tjsb", "allbank", "ucobank", "centralbank", "mahb", "psb",
  "sib", "kbl", "kvb", "hsbc", "citi", "uboi", "vijb", "gpay", "phonepe"
];
// Not followed by more word characters or ".letters" (that would be a real email domain).
const UPI_KNOWN_REGEX = new RegExp(`(?<![\\w.@-])[A-Za-z0-9._-]{2,64}@(?:${UPI_HANDLES.join("|")})(?!\\w|\\.[A-Za-z])`, "gi");
const UPI_GENERIC_REGEX = /(?<![\w.@-])[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,32}(?!\w|\.[A-Za-z])/g;
const UPI_KEYWORDS = ["upi", "vpa", "gpay", "google pay", "phonepe", "paytm", "bhim"];

// IPv4: four 0-255 octets. A bare one is often a software version ("1.2.3.4"),
// so it needs a networking cue nearby, unless it is in a private range (10/8,
// 172.16/12, 192.168/16), which is network configuration, not a version.
const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4_REGEX = new RegExp(`(?<![\\d.])${OCTET}(?:\\.${OCTET}){3}(?!\\d|\\.\\d)`, "g");
const IP_KEYWORDS = [
  "ip address", "ipaddr", "ipv4", "ipv6", "ip:", "ip=", "ip is", " ip ", "server", "host", "ssh ",
  "ping ", "gateway", "vpn", "subnet", "dns", "firewall", "router", "port "
];
function isPrivateIpv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || (a === 172 && (b as number) >= 16 && (b as number) <= 31) || (a === 192 && b === 168);
}
// IPv6: the full eight-group form is unambiguous; the "::" shorthand also
// matches things like C++ "a::b", so it needs a cue.
const IPV6_FULL_REGEX = /(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])/gi;
const IPV6_SHORT_REGEX = /(?<![\w:])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?(?![\w:])/gi;

// Passwords: a label, a separator, then the value. Two shapes:
//  - "password: x" / "pwd = x" (explicit separator): any value of 3+ characters
//    that isn't an obvious placeholder.
//  - "my password is x" (prose): the value must look like a password — contain
//    a digit or symbol, or an uppercase letter after the first — because
//    "password is required" and "PIN is invalid" are ordinary sentences.
// "pin" is only a password when it is not "pin code" (a postal code).
const PW_LABEL = String.raw`(?:password|passwd|pwd|passcode|pass\s?word|pin(?!\s?code)|otp|one[- ]time (?:password|code|pin)|secret\s?code|cvv|cvc)`;
// The value ends before any closing punctuation ( . ? : ) ) that is followed by a
// space, quote or the end of the text: "the OTP is 482913." reports 482913.
const PW_VALUE = String.raw`["'“‘\`]?([^\s"'”’\`,;]{3,64}?)(?=[.?:)]*(?:[\s"'”’\`,;]|$))`;
const PASSWORD_LABELLED_REGEX = new RegExp(String.raw`\b${PW_LABEL}\b["'”’]?\s*[:=]\s*${PW_VALUE}`, "gid");
const PASSWORD_PROSE_REGEX = new RegExp(String.raw`\b${PW_LABEL}\b["'”’]?\s+(?:is|are|was|will be)\s+${PW_VALUE}`, "gid");
const PASSWORD_PLACEHOLDERS = new Set(["none", "null", "nil", "required", "hidden", "empty", "unknown", "secret", "password", "yourpassword", "n/a", "na", "tbd", "todo"]);
// The value capture runs up to the next space, so it swallows a sentence's
// closing punctuation ("required." / "invalid!"). Judge the word without that
// punctuation — otherwise the full stop itself looks like a password symbol.
// The reported span still includes it (a real password may end in "!").
const stripTrailingPunctuation = (value: string): string => value.replace(/[.!?:)]+$/, "");
function isPlaceholderPassword(value: string): boolean {
  const bare = stripTrailingPunctuation(value);
  return /^(.)\1*$/.test(bare) || PASSWORD_PLACEHOLDERS.has(bare.toLowerCase());
}
function looksLikePassword(value: string): boolean {
  const bare = stripTrailingPunctuation(value);
  return /[\d]/.test(bare) || /[^A-Za-z']/.test(bare) || (/[a-z]/.test(bare) && /[A-Z]/.test(bare.slice(1)));
}

// Person names. Words that are not names: connectors and function words,
// pronouns, common adjectives ("I am Available"), and the document/field words
// that follow "my wife's ..." ("my mother's Aadhar number"). A capture that ends
// at one of the FUNCTION words is trimmed there by the regex; a capture that
// CONTAINS any listed word is rejected.
const FUNCTION_WORDS = (
  "and but or nor so yet i im i'm ive i've my me mine we our you your he she it its they them the a an is am are was were be been " +
  "being do does did will would could should may might must shall can from in at on with without who whom whose which that this " +
  "these those to of for by as if then than too also just only very really quite not no yes all any some one two more most other " +
  "live lives work works want wants need needs have has had please thanks thank because here there how what when where why"
).split(" ");
const NON_NAME_WORDS = (
  "sorry happy glad going trying looking writing using new currently still now able unable sure aware available interested " +
  "confused curious excited worried concerned responsible fine good great okay ok back done ready important wrong correct right " +
  "private public secret confidential unique common long short easy hard unknown hidden required sir madam dear hello hi hey " +
  "gemini claude chatgpt assistant ai ca ceo aadhaar aadhar adhar adhaar pan passport account phone mobile email number card " +
  "name address salary id uid bank savings refund ticket status form date document details information help question problem " +
  "issue loan tax return"
).split(" ");
const NAME_STOPWORDS = new Set([...FUNCTION_WORDS, ...NON_NAME_WORDS]);
function looksLikeName(value: string): boolean {
  if (!notToken(value)) return false;
  return value.split(/\s+/).every((word) => {
    const bare = word.toLowerCase().replace(/['’.]/g, "");
    const minLength = /^[A-Z]/.test(word) ? 2 : 3; // a lowercase word this short is a function word, not a name
    return !NAME_STOPWORDS.has(bare) && bare.length >= minLength;
  });
}
// Regex-level guard used by the any-case pattern, so a name followed by "and I
// work at..." or "to me" is captured only up to the function word.
const STOP_ALT = `(?:${FUNCTION_WORDS.map((w) => w.replace(/'/g, "'")).join("|")})`;
const NAME_WORD = String.raw`(?!${STOP_ALT}\b)[A-Za-z][A-Za-z.'’-]{1,29}`;
const NAME_ANYCASE = String.raw`(${NAME_WORD}(?:[ \t]+${NAME_WORD}){0,3})`;
const NAME_CAPS = String.raw`([A-Z][a-z]{1,29}(?:[ \t]+[A-Z][a-z]{1,29}){0,2})`;

// "my name is Sai Prathumnan", "Full name: rahul verma", "myself Priya" — any case,
// because people type names in lowercase; the stopword guard ends the capture.
const NAME_STRONG_REGEX = new RegExp(
  String.raw`(?:\bmy (?:full |first |last )?name(?:'s|’s| is)|\bmyself|\b(?:full|first|last|middle|customer|patient|applicant|employee|beneficiary|nominee|father'?s|mother'?s|spouse|husband'?s|wife'?s) name|\baccount holder(?: name)?|\bbeneficiary|\bnominee|(?:^|\n)[ \t]*name)[ \t]*(?:is|[:=-])?[ \t]*${NAME_ANYCASE}`,
  "gid"
);
// "I'm Rahul Verma", "I am Priya Sharma": capitalization is the cue that it is a name, not "I'm tired".
const NAME_INTRO_REGEX = new RegExp(String.raw`\b(?:I'm|I’m|I am)[ \t]+${NAME_CAPS}`, "gd");
// "Mr Sharma", "Dr. Anita Rao", "Smt Lakshmi".
const NAME_TITLE_REGEX = new RegExp(String.raw`\b(?:Mr|Mrs|Ms|Miss|Dr|Prof|Shri|Smt|Sri|Kumari)\.?[ \t]+${NAME_CAPS}`, "gd");
// "my wife Priya", "my friend Sarah Khan", "My mother's name is ..." is covered above.
const NAME_RELATION_REGEX = new RegExp(
  String.raw`\b[Mm]y (?:wife|husband|mother|father|mom|dad|son|daughter|brother|sister|friend|colleague|boss|manager|client|patient|neighbou?r|uncle|aunt|cousin|partner)(?:'s|’s)?[ \t]+(?:name is[ \t]+)?${NAME_CAPS}`,
  "gd"
);

// Addresses: a labelled address, or a street line ("12 MG Road"), or a postal code with a cue.
const ADDRESS_STREET_WORDS =
  "road|rd|street|lane|ln|avenue|ave|nagar|colony|marg|layout|sector|apartments?|residency|enclave|extension|puram|vihar|highway|boulevard|blvd";
const ADDRESS_LABELLED_REGEX =
  /(?<!\b(?:email|e-mail|ip|web|mac|url|wallet|contract)\s)(?:\baddress|\bresiding at|\bresides at|\bresident of|\blive at|\blives at|\bliving at|\bstay at|\bstaying at|\blocated at|\bsituated at)\b["']?[ \t]*(?:is|are|was)?[ \t]*[:=-]?[ \t]*([^\n.;!?]{8,150})/gid;
const ADDRESS_STREET_REGEX = new RegExp(
  String.raw`\b\d{1,5}[A-Za-z]?(?:[ ,/-]{1,3}[A-Za-z0-9.'-]{1,30}){1,6}?[ ,]{1,3}(?:${ADDRESS_STREET_WORDS})\b(?:(?:[ ,]{1,3}[A-Za-z][A-Za-z ]{1,30})?[ ,]{1,3}\d{5,6})?`,
  "gi"
);
const PIN_REGEX = /(?<!\d)\d{6}(?!\d)/g;
const PIN_KEYWORDS = ["pin code", "pincode", "pin:", "pin no", "postal code", "zip"];
const ZIP_REGEX = /(?<!\d)\d{5}(?:-\d{4})?(?!\d)/g;
const ZIP_KEYWORDS = ["zip", "zipcode", "zip code", "postal code"];
function looksLikeAddress(value: string): boolean {
  return notToken(value) && (/\d/.test(value) || /,/.test(value) || new RegExp(`\\b(?:${ADDRESS_STREET_WORDS})\\b`, "i").test(value));
}

export const PATTERNS: PatternSpec[] = [
  {
    type: "PAN",
    regex: PAN_REGEX,
    contextKeywords: ["pan", "pan card", "pan no", "pan number", "permanent account number", "income tax", "itr"]
  },
  {
    type: "AADHAAR",
    regex: AADHAAR_REGEX,
    contextKeywords: AADHAAR_KEYWORDS
  },
  {
    type: "AADHAAR",
    regex: AADHAAR_LOOSE_REGEX,
    contextKeywords: AADHAAR_NAME_KEYWORDS,
    requireContext: true,
    validate: (m) => {
      const n = digitCount(m);
      return n >= 8 && n <= 16;
    }
  },
  {
    type: "PHONE",
    regex: PHONE_REGEX,
    contextKeywords: ["phone", "mobile", "contact", "whatsapp", "cell", "call me"]
  },
  {
    type: "PHONE",
    regex: PHONE_INTL_REGEX,
    contextKeywords: ["phone", "mobile", "contact", "whatsapp", "cell", "call me"]
  },
  {
    type: "EMAIL",
    regex: EMAIL_REGEX,
    contextKeywords: ["email", "e-mail", "mail", "contact"]
  },
  {
    type: "API_KEY",
    regex: API_KEY_REGEX,
    contextKeywords: ["api key", "apikey", "token", "secret", "credential", "bearer", "authorization"]
  },
  // Deliberately after AADHAAR: on an exact score/length/distance tie the
  // earlier entry wins, and a 12-digit number with both an Aadhaar and an
  // account keyword nearby should read as the more specific Aadhaar.
  {
    type: "BANK_ACCOUNT",
    regex: BANK_ACCOUNT_REGEX,
    contextKeywords: BANK_ACCOUNT_KEYWORDS,
    requireContext: true,
    validate: (m) => {
      const n = digitCount(m);
      return n >= 9 && n <= 18;
    }
  },
  {
    type: "CREDIT_CARD",
    regex: CREDIT_CARD_REGEX,
    contextKeywords: CREDIT_CARD_KEYWORDS,
    validate: (m) => {
      const n = digitCount(m);
      return n >= 13 && n <= 19;
    },
    acceptIf: (m, hasContext) => hasContext || luhnIsValid(m.replace(/\D/g, "")) || CARD_GROUPING.test(m)
  },
  { type: "SSN", regex: SSN_GROUPED_REGEX, contextKeywords: SSN_KEYWORDS },
  { type: "SSN", regex: SSN_BARE_REGEX, contextKeywords: SSN_KEYWORDS, requireContext: true },
  { type: "PASSPORT", regex: PASSPORT_REGEX, contextKeywords: PASSPORT_KEYWORDS, requireContext: true },
  { type: "UPI_ID", regex: UPI_KNOWN_REGEX, contextKeywords: UPI_KEYWORDS },
  { type: "UPI_ID", regex: UPI_GENERIC_REGEX, contextKeywords: UPI_KEYWORDS, requireContext: true },
  {
    type: "IP_ADDRESS",
    regex: IPV4_REGEX,
    contextKeywords: IP_KEYWORDS,
    acceptIf: (m, hasContext) => hasContext || isPrivateIpv4(m)
  },
  { type: "IP_ADDRESS", regex: IPV6_FULL_REGEX, contextKeywords: IP_KEYWORDS },
  { type: "IP_ADDRESS", regex: IPV6_SHORT_REGEX, contextKeywords: IP_KEYWORDS, requireContext: true },
  {
    type: "PASSWORD",
    regex: PASSWORD_LABELLED_REGEX,
    contextKeywords: [],
    valueGroup: 1,
    validate: (v) => notToken(v) && !isPlaceholderPassword(v)
  },
  {
    type: "PASSWORD",
    regex: PASSWORD_PROSE_REGEX,
    contextKeywords: [],
    valueGroup: 1,
    validate: (v) => notToken(v) && !isPlaceholderPassword(v) && looksLikePassword(v)
  },
  { type: "PERSON_NAME", regex: NAME_STRONG_REGEX, contextKeywords: [], valueGroup: 1, validate: looksLikeName },
  { type: "PERSON_NAME", regex: NAME_INTRO_REGEX, contextKeywords: [], valueGroup: 1, validate: looksLikeName },
  { type: "PERSON_NAME", regex: NAME_TITLE_REGEX, contextKeywords: [], valueGroup: 1, validate: looksLikeName },
  { type: "PERSON_NAME", regex: NAME_RELATION_REGEX, contextKeywords: [], valueGroup: 1, validate: looksLikeName },
  { type: "ADDRESS", regex: ADDRESS_LABELLED_REGEX, contextKeywords: [], valueGroup: 1, validate: looksLikeAddress },
  // A street line needs a capitalized word ("12 MG Road"): "3 big road signs" is not an address.
  { type: "ADDRESS", regex: ADDRESS_STREET_REGEX, contextKeywords: [], validate: (v) => notToken(v) && /[A-Z]/.test(v) },
  { type: "ADDRESS", regex: PIN_REGEX, contextKeywords: PIN_KEYWORDS, requireContext: true },
  { type: "ADDRESS", regex: ZIP_REGEX, contextKeywords: ZIP_KEYWORDS, requireContext: true }
];

// Used by index.ts for the context-gated generic-entropy fallback.
export const API_KEY_CONTEXT_KEYWORDS = PATTERNS.find((p) => p.type === "API_KEY")!.contextKeywords;
