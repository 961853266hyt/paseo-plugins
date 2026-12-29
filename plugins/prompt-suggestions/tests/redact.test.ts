import { describe, expect, test } from "vitest";
import { redact } from "../server/redact";
import { buildTranscript } from "../server/transcript";

describe("redact", () => {
  test.each([
    `sk-ant-${"abcdefghij".repeat(3)}`,
    "ghp_abcdefghijklmnopqrstuvwxyz",
    "AKIAABCDEFGHIJKLMNOP",
    "Authorization: Bearer abcdefghijklmnopqrstuvwxyz",
    "postgres://odoo:hunter2hunter2@db:5432",
    'API_KEY="abcdef123456"',
    "password: hunter2hunter2",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\n-----END RSA PRIVATE KEY-----",
  ])("masks %s", (secret) => {
    expect(redact(`set ${secret} now`)).toContain("[redacted]");
    expect(redact(secret)).not.toMatch(/abcdefghij|hunter2|MIIE|ABCDEFGH|abcdef123/);
  });

  test("leaves ordinary text alone", () => {
    const text = "Run the tests, then check the token count in utils/date.py";
    expect(redact(text)).toBe(text);
  });

  test("applies to what leaves the daemon", () => {
    const transcript = buildTranscript([
      { type: "user_message", text: "use password=hunter2hunter2" },
    ]);
    expect(transcript).not.toContain("hunter2");
  });
});
