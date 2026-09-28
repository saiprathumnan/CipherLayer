import type { DataType } from "../detector/types";

/**
 * A realistic "story mode" prompt: one person pasting family KYC / tax / bank
 * details into an AI chat and asking for help. The person's own name is one of
 * the protected values (PERSON_NAME, detected from the "I'm ..." cue); the IFSC
 * code, the year, the amount and the ticket number are not personal and must
 * come through untouched. Every identifier is written the
 * way people actually type them — mixed casing, every spelling of "Aadhaar",
 * grouped and ungrouped, a Hindi-script line, the same value in two formats —
 * and none of it is required to be a real identifier (CipherLayer.md §7).
 *
 * Shared between story.test.ts (unit level) and the live-browser check that
 * replays this exact text through the ChatGPT and Claude adapters, so both
 * exercise the same thing.
 */
export interface StorySecret {
  /** Exactly as it appears in STORY. */
  value: string;
  type: DataType;
}

export const STORY = `Hi, I need help drafting a message to my CA. Some background first.

I'm Rahul Verma. My PAN is abcde1234f (older forms just say Pan: ABCDE1234F, the same card). My wife's PAN card number is PQRSX 9876 K.

For KYC they asked for my Aadhaar: 1234 5678 9012. My adhar card prints it as 1234-5678-9012, which is the same number. My mother's Aadhar number is 2345 6789 0123 and my father's ADHAAR is 987654321012. The Hindi copy says आधार: १२३४ ५६७८ ९०१२.

Salary goes to my HDFC savings account number 50100123456789 (IFSC HDFC0001234). My wife's SBI a/c no. 30123456789 is where the refund should go. We also hold a joint account, 0012 3456 7890 1234.

You can reach me on +91 98765 43210 or rahul.verma@example.com.

The refund for assessment year 2024-25 is ₹18,450 and the ticket is #48213. Please draft a polite email to my CA asking him to confirm the refund status. Keep it under 150 words.`;

/** Every sensitive value in STORY and the type it must be protected as. */
export const STORY_SECRETS: StorySecret[] = [
  { value: "Rahul Verma", type: "PERSON_NAME" },
  { value: "abcde1234f", type: "PAN" },
  { value: "ABCDE1234F", type: "PAN" },
  { value: "PQRSX 9876 K", type: "PAN" },
  { value: "1234 5678 9012", type: "AADHAAR" },
  { value: "1234-5678-9012", type: "AADHAAR" },
  { value: "2345 6789 0123", type: "AADHAAR" },
  { value: "987654321012", type: "AADHAAR" },
  { value: "१२३४ ५६७८ ९०१२", type: "AADHAAR" },
  { value: "50100123456789", type: "BANK_ACCOUNT" },
  { value: "30123456789", type: "BANK_ACCOUNT" },
  { value: "0012 3456 7890 1234", type: "BANK_ACCOUNT" },
  { value: "+91 98765 43210", type: "PHONE" },
  { value: "rahul.verma@example.com", type: "EMAIL" }
];

/**
 * Ordinary text and numbers that must survive untouched (§24, prompt
 * integrity) — includes numbers that merely look numeric.
 */
export const STORY_MUST_SURVIVE = [
  "Hi, I need help drafting a message to my CA. Some background first.",
  "I'm ",
  "assessment year 2024-25",
  "₹18,450",
  "#48213",
  "(IFSC HDFC0001234)",
  "Please draft a polite email to my CA asking him to confirm the refund status. Keep it under 150 words."
];

// ---------------------------------------------------------------------------
// FULL_STORY — every data type CipherLayer detects, in one realistic message.
// A person pasting everything a bank asked for into an AI chat: all fourteen
// types (names, PAN, Aadhaar, email, phones, bank account, card + CVV, UPI id,
// SSN, passport, two addresses, three IP addresses, four passwords/PINs/OTPs,
// an API key, a JWT and a private-key header). Every value is made up.
// ---------------------------------------------------------------------------
export const FULL_STORY = `Hi, I'm Priya Nair and I need help preparing a home-loan application. Here is everything the bank asked for, so please don't ask me to repeat any of it.

Name: priya nair (the same as on my PAN). My PAN is fghij5678k and my husband Arjun Menon's PAN card number is KLMNO 4321 P. My Aadhaar is 3456 7890 1234 and his is 4567-8901-2345.

For tax purposes my email is priya.nair@example.org. You can call me on +91 91234 56789 or (+91) 99887 76655.

My salary goes to my ICICI savings account number 601234567890 (IFSC ICICI0001234). My debit card is 5500 0000 0000 0004, cvv: 731, expiry 08/29. I also use UPI: priya.nair@okicici.

For the overseas job I also have a US tax number, SSN 219-09-9999, and my passport number is Z1234567.

I live at Flat 302, Green Residency, Sector 21, Noida 201301. Deliver the documents to 45 Park Avenue, New Delhi 110001 if I'm not home.

Our office server is at 203.0.113.42, the router is 192.168.1.1 and the IPv6 gateway is 2001:0db8:85a3:0000:0000:8a2e:0370:7334.

Logins: the portal password is Tr0ub4dor&3, my ATM pin is 4821 and the OTP is 482913. The API key for the credit bureau is sk-proj-Ab12Cd34Ef56Gh78Ij90Kl12Mn34 and the session token is eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcml5YSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV. My key file starts with -----BEGIN PRIVATE KEY----- (I removed the rest).

Please draft a polite cover note to the branch manager asking for a callback about a loan of ₹12,50,000 over 5 years at 9.5% (reference #77102). Keep it under 120 words.`;

/** Every sensitive value in FULL_STORY, exactly as written there, and the type it must be protected as. */
export const FULL_STORY_SECRETS: StorySecret[] = [
  { value: "Priya Nair", type: "PERSON_NAME" },
  { value: "priya nair", type: "PERSON_NAME" },
  { value: "Arjun Menon", type: "PERSON_NAME" },
  { value: "fghij5678k", type: "PAN" },
  { value: "KLMNO 4321 P", type: "PAN" },
  { value: "3456 7890 1234", type: "AADHAAR" },
  { value: "4567-8901-2345", type: "AADHAAR" },
  { value: "priya.nair@example.org", type: "EMAIL" },
  { value: "+91 91234 56789", type: "PHONE" },
  { value: "(+91) 99887 76655", type: "PHONE" },
  { value: "601234567890", type: "BANK_ACCOUNT" },
  { value: "5500 0000 0000 0004", type: "CREDIT_CARD" },
  { value: "731", type: "PASSWORD" },
  { value: "priya.nair@okicici", type: "UPI_ID" },
  { value: "219-09-9999", type: "SSN" },
  { value: "Z1234567", type: "PASSPORT" },
  { value: "Flat 302, Green Residency, Sector 21, Noida 201301", type: "ADDRESS" },
  { value: "45 Park Avenue, New Delhi 110001", type: "ADDRESS" },
  { value: "203.0.113.42", type: "IP_ADDRESS" },
  { value: "192.168.1.1", type: "IP_ADDRESS" },
  { value: "2001:0db8:85a3:0000:0000:8a2e:0370:7334", type: "IP_ADDRESS" },
  { value: "Tr0ub4dor&3", type: "PASSWORD" },
  { value: "4821", type: "PASSWORD" },
  { value: "482913", type: "PASSWORD" },
  { value: "sk-proj-Ab12Cd34Ef56Gh78Ij90Kl12Mn34", type: "API_KEY" },
  { value: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwcml5YSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV", type: "API_KEY" },
  { value: "-----BEGIN PRIVATE KEY-----", type: "API_KEY" }
];

/** Ordinary text and numbers in FULL_STORY that must survive untouched. */
export const FULL_STORY_MUST_SURVIVE = [
  "and I need help preparing a home-loan application.",
  "Here is everything the bank asked for, so please don't ask me to repeat any of it.",
  "(IFSC ICICI0001234)",
  "expiry 08/29",
  "if I'm not home",
  "Please draft a polite cover note to the branch manager asking for a callback",
  "₹12,50,000",
  "over 5 years at 9.5%",
  "(reference #77102)",
  "Keep it under 120 words."
];
