import { describe, expect, test } from "vitest";
import { describeOther } from "./other";
import { parseInput } from "./parse";

const about = (text: string) => {
  const input = parseInput(text);
  if (input.kind !== "other") throw new Error(`a link: ${input.url.href}`);
  return { label: input.label, ...describeOther(input) };
};
/** The parts as an object, which is easier to read and compare. */
const parts = (text: string) => Object.fromEntries(about(text).parts.map(({ name, value }) => [name, value]));
const ids = (text: string) => about(text).findings.map(({ severity, id }) => `${severity} ${id}`);

describe("reads what is inside", () => {
  test.each<[string, Record<string, string>]>([
    ["WIFI:S:Cafe;T:WPA;P:secret;;", { Network: "Cafe", Password: "secret" }],
    [String.raw`WIFI:T:WPA;S:Bar \; Grill\: 1;P:a\\b\,c;H:true;;`, { Network: "Bar ; Grill: 1", Password: "a\\b,c" }],
    ["tel:+1-555-0100", { Number: "+1-555-0100" }],
    ["SMSTO:+15550100:See you: at 5", { To: "+15550100", Message: "See you: at 5" }],
    ["sms:+15550100?body=JOIN%20NOW", { To: "+15550100", Message: "JOIN NOW" }],
    ["sms:+15550100;?&body=Hi", { To: "+15550100", Message: "Hi" }],
    ["mailto:a@example.com?subject=Hi%20you&body=1+1&cc=b@example.com", { To: "a@example.com", Copy: "b@example.com", Subject: "Hi you", Message: "1+1" }],
    ["MATMSG:TO:a@example.com;SUB:Hello;BODY:Text;;", { To: "a@example.com", Subject: "Hello", Message: "Text" }],
    ["a@example.com", { To: "a@example.com" }],
    ["geo:40.7,-74.0?q=Joe%27s%20Bar", { Place: "Joe's Bar", Coordinates: "40.7,-74.0" }],
    [
      "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lopez;Ana;;;\r\nFN:Ana\r\n  Lopez\r\nORG:City Bank;Support\r\nitem1.TEL;TYPE=cell:+15550100\r\nTEL:+15550101\r\nEMAIL:ana@example.com\r\nURL:www.example.com\r\nEND:VCARD",
      { Name: "Ana Lopez", Organization: "City Bank, Support", Phone: "+15550100, +15550101", Email: "ana@example.com", Website: "www.example.com" },
    ],
    ["MECARD:N:Lopez,Ana;TEL:+15550100;;", { Name: "Ana Lopez", Phone: "+15550100" }],
    [
      String.raw`BEGIN:VEVENT${"\n"}SUMMARY:Party\, 2nd floor${"\n"}DTSTART:20270103T180000Z${"\n"}LOCATION:Main St${"\n"}END:VEVENT`,
      { Title: "Party, 2nd floor", Starts: "2027-01-03 18:00 UTC", Place: "Main St" },
    ],
    ["BEGIN:VEVENT\nSUMMARY:Fair\nDTSTART;VALUE=DATE:20270103\nEND:VEVENT", { Title: "Fair", Starts: "2027-01-03" }],
    ["bitcoin:1BoatSLRHtKNngkdXEeobR76b53LETtpyT?amount=0.5&label=Shop", { To: "1BoatSLRHtKNngkdXEeobR76b53LETtpyT", Name: "Shop", Amount: "0.5 BTC" }],
    ["upi://pay?pa=shop@bank&pn=Tea%20Shop&am=120.00&cu=INR&tn=Tea", { To: "shop@bank", Name: "Tea Shop", Amount: "120.00 INR", Note: "Tea" }],
    ["ethereum:0xAbC@1?value=1500000000000000000", { To: "0xAbC", Amount: "1.5 ETH" }],
    // The first address is the token's. The money goes to the one inside.
    ["ethereum:0xToken@1/transfer?address=0xThief&uint256=5", { To: "0xThief" }],
    ["BCD\n002\n1\nSCT\nBICXXX\nRed Cross\nBE72000000001616\nEUR12.5\n\n\nHelp", { To: "BE72000000001616", Name: "Red Cross", Amount: "12.5 EUR", Note: "Help" }],
    ["otpauth://totp/GitHub:ana@example.com?secret=ABC&issuer=GitHub", { Service: "GitHub", Account: "ana@example.com" }],
    ["whatsapp://send?text=hi", { App: "whatsapp" }],
    ["Table 12", {}],
  ])("%j", (text, expected) => {
    expect(parts(text)).toEqual(expected);
  });

  test("reads the payment codes that shops print", () => {
    const code = "00020101021226580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865405" + "12.505802BR5913FULANO DE TAL6008BRASILIA62070503***6304ABCD";
    expect(about(code).label).toBe("Payment request");
    expect(parts(code)).toEqual({ Name: "FULANO DE TAL", City: "BRASILIA", Amount: "12.50 BRL" });
  });

  test("a number that only starts like a payment code stays plain text", () => {
    expect(about("00020101021").label).toBe("Plain text");
  });

  test("removes characters that could disguise a value", () => {
    expect(parts("WIFI:S:Ca\u202Efe\u200B;;")).toEqual({ Network: "Cafe" });
  });

  test("survives broken codes", () => {
    for (const text of ["WIFI:", "wifi:\\", "tel:%", "mailto:%E0%A4%A", "sms:", "BEGIN:VCARD", "upi:", "ethereum:0x1?value=x", "otpauth:x", "geo:", "BCD\n002\n1\nSCT"]) {
      expect(() => about(text), text).not.toThrow();
    }
  });
});

describe("warns about", () => {
  test.each<[string, string[]]>([
    ["WIFI:S:Cafe;T:WPA;P:secret;;", ["info who-runs-it"]],
    ["WIFI:S:Free;;", ["weak open-network", "info who-runs-it"]],
    ["WIFI:S:Old;T:WEP;P:12345;;", ["weak open-network", "info who-runs-it"]],
    ["tel:+15550100", ["info unknown-number"]],
    ["tel:+1 (900) 555-0100", ["medium costly-number"]],
    ["tel:+979123456789", ["medium costly-number"]],
    ["tel:**21*+15550100%23", ["strong redirects-calls"]],
    ["tel:*72 555 0100", ["strong redirects-calls"]],
    ["tel:*%2306%23", ["medium phone-code"]],
    ["SMSTO:+15550100:hello", ["info you-send-it"]],
    ["SMSTO:+19005550100:hello", ["medium costly-number", "info you-send-it"]],
    ["SMSTO:7726:JOIN", ["weak short-number", "info you-send-it"]],
    ["mailto:a@example.com", ["info you-send-it"]],
    ["mailto:a@example.com?bcc=b@example.com", ["medium hidden-copy", "info you-send-it"]],
    ["geo:40.7,-74.0", []],
    ["BEGIN:VCARD\nFN:Ana\nTEL:+15550100\nEND:VCARD", ["info anyone-can-write"]],
    ["BEGIN:VCARD\nFN:PayPal Support\nTEL:+15550100\nEND:VCARD", ["medium uses-brand", "info anyone-can-write"]],
    ["bitcoin:1Boat", ["medium pays-someone"]],
    ["otpauth://totp/x?secret=ABC", ["info keep-secret"]],
    ["sgnl://linkdevice?uuid=x&pub_key=y", ["strong links-device"]],
    ["tg://login?token=x", ["strong links-device"]],
    ["2@AbCdEf0123456789,AbCdEf0123456789=,x=", ["strong links-device"]],
    ["itms-services://?action=download-manifest&url=https://a.example/x.plist", ["strong installs-app"]],
    ["intent://scan/#Intent;scheme=zxing;end", ["medium opens-any-app"]],
    ["whatsapp://send?text=hi", ["info opens-app"]],
    ["Table 12", []],
  ])("%j", (text, expected) => {
    expect(ids(text)).toEqual(expected);
  });

  test.each([
    ["tel:**21*+15550100%23", "dangerous"],
    ["bitcoin:1Boat", "suspicious"],
    ["WIFI:S:Free;;", "info"],
    ["Table 12", "info"],
  ])("%j is %s", (text, level) => {
    expect(about(text).level).toBe(level);
  });
});

test.each([
  ["BEGIN:VCARD\nFN:Ana\nURL:www.example.com\nEND:VCARD", ["www.example.com"]],
  ["BEGIN:VEVENT\nSUMMARY:x\nDESCRIPTION:Join https://a.example/x. Bye\nURL:https://b.example/\nEND:VEVENT", ["https://a.example/x", "https://b.example/"]],
  ["SMSTO:+15550100:see https://a.example/", ["https://a.example/"]],
  ["https://a.example and https://b.example and https://a.example", ["https://a.example", "https://b.example"]],
  ["itms-services://?action=download-manifest&url=https://a.example/x.plist", []],
  ["Table 12", []],
])("finds the links inside %j", (text, links) => {
  expect(about(text).links).toEqual(links);
});
