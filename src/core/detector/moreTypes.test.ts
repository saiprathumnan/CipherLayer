import { describe, expect, it } from "vitest";
import { detect } from "./index";

// F-05 — SSN, passport, UPI id, IP address, password, person name, address.
//
// Each group has (1) things that MUST be detected, with the exact value that
// should be replaced, and (2) ordinary text that must NOT be, because a
// detector that cries wolf gets switched off.

function values(text: string, type: string): string[] {
  return detect(text)
    .filter((d) => d.type === type)
    .map((d) => d.value);
}

describe("SSN", () => {
  it.each([
    ["My SSN is 123-45-6789.", "123-45-6789"],
    ["ssn 123 45 6789 on file", "123 45 6789"],
    ["Social security number: 123456789", "123456789"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "SSN")).toEqual([expected]);
  });

  it.each([
    ["nine bare digits with no SSN cue", "Order 123456789 shipped"],
    ["area 000", "000-12-3456"],
    ["area 666", "666-12-3456"],
    ["area 9xx", "900-12-3456"],
    ["group 00", "123-00-6789"],
    ["serial 0000", "123-45-0000"],
    ["an Indian mobile number", "Call +91 98765 43210"]
  ])("does not flag %s", (_label, text) => {
    expect(values(text, "SSN")).toEqual([]);
  });
});

describe("PASSPORT", () => {
  it.each([
    ["Passport number K1234567", "K1234567"],
    ["my passport is AB1234567.", "AB1234567"],
    ["passport: 123456789", "123456789"],
    ["passport no k1234567", "k1234567"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "PASSPORT")).toEqual([expected]);
  });

  it("needs the word 'passport' nearby", () => {
    expect(values("Reference K1234567 attached", "PASSPORT")).toEqual([]);
    expect(values("Ticket 123456789", "PASSPORT")).toEqual([]);
  });
});

describe("UPI_ID", () => {
  it.each([
    ["pay to rahul@okhdfcbank now", "rahul@okhdfcbank"],
    ["sai.p-1@ybl", "sai.p-1@ybl"],
    ["UPI id: rahul@mybank", "rahul@mybank"],
    ["my vpa is priya_k@paytm", "priya_k@paytm"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "UPI_ID")).toEqual([expected]);
  });

  it("does not treat an ordinary email as a UPI id, or an unknown handle without a UPI cue as one", () => {
    expect(values("mail rahul@example.com", "UPI_ID")).toEqual([]);
    expect(values("mail rahul@example.com", "EMAIL")).toEqual(["rahul@example.com"]);
    expect(values("user@upi.com", "UPI_ID")).toEqual([]); // a real domain after the handle
    expect(values("see rahul@mybank", "UPI_ID")).toEqual([]);
  });
});

describe("IP_ADDRESS", () => {
  it.each([
    ["server 203.0.113.42 is down", "203.0.113.42"],
    ["ping 8.8.8.8", "8.8.8.8"],
    ["router at 192.168.1.1", "192.168.1.1"],
    ["Use 10.0.0.5 please", "10.0.0.5"], // private range: network config, not a version number
    ["ip address 172.16.4.9", "172.16.4.9"],
    ["host 2001:0db8:85a3:0000:0000:8a2e:0370:7334", "2001:0db8:85a3:0000:0000:8a2e:0370:7334"],
    ["ipv6 fe80::1", "fe80::1"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "IP_ADDRESS")).toEqual([expected]);
  });

  it.each([
    ["a bare public-looking version string", "Upgrade to 1.2.3.4 today"],
    ["an out-of-range 'octet'", "Build 10.0.19045.1"],
    ["a bare loopback address", "127.0.0.1"],
    ["C++ scope", "call std::vector or a::b"],
    ["a clock time", "Meet at 12:30:45"],
    ["a date", "12.09.2026"]
  ])("does not flag %s", (_label, text) => {
    expect(values(text, "IP_ADDRESS")).toEqual([]);
  });
});

describe("PASSWORD", () => {
  it.each([
    ["my password is hunter2", "hunter2"],
    ["Password = Sup3rS3cret!", "Sup3rS3cret!"],
    ["password: correcthorse", "correcthorse"], // explicit separator: any value
    ["pwd: abc", "abc"],
    ["my pin is 4821", "4821"],
    ["otp is 482913", "482913"],
    ["cvv: 123", "123"],
    ['{"password": "abc123"}', "abc123"],
    ["the passcode is Ab9!xyz", "Ab9!xyz"]
  ])("detects %j and replaces only the value", (text, expected) => {
    expect(values(text, "PASSWORD")).toEqual([expected]);
  });

  it("still catches a password that ends in punctuation, and one at the end of a sentence", () => {
    expect(values("my password is Sup3rS3cret!", "PASSWORD")).toEqual(["Sup3rS3cret!"]);
    expect(values("my password is hunter2.", "PASSWORD")).toEqual(["hunter2"]); // the full stop is the sentence's, not the password's
    expect(values("The OTP is 482913.", "PASSWORD")).toEqual(["482913"]);
    expect(values("password: pa.ss1 next", "PASSWORD")).toEqual(["pa.ss1"]); // an inner dot stays
  });

  it("leaves the label alone: only the value is reported", () => {
    const [found] = detect("my password is hunter2");
    expect("my password is hunter2".slice(found!.start, found!.end)).toBe("hunter2");
  });

  it.each([
    "the password is required.",
    "your PIN is invalid!",
    "Password is wrong.",
    "my password is swordfish.", // all lowercase in prose: not distinguishable from a sentence (documented limit)
    "password: none.",
    "the password is required",
    "your password is incorrect",
    "the pin is invalid",
    "Password: ********",
    "password: none",
    "PIN code is 560001",
    "we reset the password yesterday",
    "password is <PASSWORD_1a2b3c4d>"
  ])("does not flag %j", (text) => {
    expect(values(text, "PASSWORD")).toEqual([]);
  });
});

describe("PERSON_NAME", () => {
  it.each([
    ["my name is Sai Prathumnan", "Sai Prathumnan"],
    ["my name is sai prathumnan and i live in Pune", "sai prathumnan"],
    ["Full name: Rahul Verma", "Rahul Verma"],
    ["Name: Priya\nDOB: 1 Jan", "Priya"],
    ["I'm Rahul Verma.", "Rahul Verma"],
    ["I am Priya Sharma and I need help", "Priya Sharma"],
    ["Dr. Anita Rao will call", "Anita Rao"],
    ["Mr Sharma said so", "Sharma"],
    ["my wife Priya is 34", "Priya"],
    ["My friend Sarah Khan works there", "Sarah Khan"],
    ["myself Ravi Kumar", "Ravi Kumar"],
    ["Account holder name: Meena Iyer", "Meena Iyer"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "PERSON_NAME")).toEqual([expected]);
  });

  it.each([
    "I'm tired",
    "I'm going to the store",
    "I am Sorry to bother you",
    "I am Available tomorrow",
    "I'm Fine, thanks",
    "my name is important to me",
    "my name is on the form",
    "My mother's Aadhar number is 1234",
    "My wife's PAN card is missing",
    "the file name: report.pdf",
    "username: rahul123",
    "my name is\nThanks for the help"
  ])("does not flag %j", (text) => {
    expect(values(text, "PERSON_NAME")).toEqual([]);
  });

  it("does not detect a bare name with no cue (documented limit)", () => {
    expect(values("Rahul called yesterday about the loan", "PERSON_NAME")).toEqual([]);
  });
});

describe("ADDRESS", () => {
  it.each([
    ["I live at 12 MG Road Bangalore", "12 MG Road Bangalore"],
    ["My address is Flat 302, Green Residency, Sector 21, Noida 201301.", "Flat 302, Green Residency, Sector 21, Noida 201301"],
    ["Home address: 45 Park Avenue, New Delhi", "45 Park Avenue, New Delhi"],
    ["Deliver to 45 Park Avenue please", "45 Park Avenue"],
    ["221B Baker Street", "221B Baker Street"]
  ])("detects %j", (text, expected) => {
    expect(values(text, "ADDRESS")).toEqual([expected]);
  });

  it("detects a postal code only with a cue", () => {
    expect(values("PIN code 560001", "ADDRESS")).toEqual(["560001"]);
    expect(values("zip 94105", "ADDRESS")).toEqual(["94105"]);
    expect(values("Order 560001 shipped", "ADDRESS")).toEqual([]);
    expect(values("Total 94105", "ADDRESS")).toEqual([]);
  });

  it.each([
    "my email address is a@b.co",
    "the IP address is 10.0.0.1",
    "3 big road signs",
    "I need 2 lane options",
    "I live in Bangalore", // city only: not an address without a street or number
    "please update the address soon"
  ])("does not flag %j as an address", (text) => {
    expect(values(text, "ADDRESS")).toEqual([]);
  });

  it("with an email address, reports the email and not an address", () => {
    expect(values("my email address is a@b.co", "EMAIL")).toEqual(["a@b.co"]);
  });
});

describe("our own placeholders are never detected again", () => {
  it.each([
    "my name is <PERSON_NAME_1a2b3c4d>",
    "password is <PASSWORD_1a2b3c4d>",
    "address: <ADDRESS_1a2b3c4d>",
    "server <IP_ADDRESS_1a2b3c4d>",
    "pay <UPI_ID_1a2b3c4d> now",
    "I'm <PERSON_NAME_1a2b3c4d5e6f7a8b>"
  ])("%j yields no detection", (text) => {
    expect(detect(text)).toEqual([]);
  });
});

describe("ordinary text produces no detections at all (false-positive guard)", () => {
  it.each([
    "Please review the document and let me know if the password policy needs an update.",
    "Can you explain how the TCP handshake works on port 443?",
    "The meeting is at 10:30 on 12/09/2026 in Conference Room 5.",
    "Version 2.10.3.4 fixes the bug (build 19045.1).",
    "She said the password is wrong again.",
    "I'm going to the store tomorrow and I am happy to help.",
    "Write a poem about the road not taken.",
    "How do I center a div? My name is not important here.",
    "Explain the difference between a stack and a queue in 3 short paragraphs.",
    "Summarize chapter 12 of the book and list 5 key ideas."
  ])("%j", (text) => {
    expect(detect(text)).toEqual([]);
  });
});
