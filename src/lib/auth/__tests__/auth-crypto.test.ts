import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../password";
import { open, seal } from "../secret-box";
import { base32Decode, base32Encode, hotp, newTotpSecret, otpauthUrl, totpStep, verifyTotp } from "../totp";

describe("passwords (scrypt)", () => {
  it("verifies the right password only", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("correct horse batterY", stored)).toBe(false);
    expect(await verifyPassword("anything", null)).toBe(false);
  });
  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });
});

describe("TOTP (RFC 6238 / 4226)", () => {
  // RFC 4226 appendix D: secret "12345678901234567890".
  const key = Buffer.from("12345678901234567890");
  it.each([
    [0, "755224"],
    [1, "287082"],
    [9, "520489"],
  ])("HOTP counter %i = %s", (counter, code) => {
    expect(hotp(key, counter)).toBe(code);
  });

  it("matches the RFC 6238 SHA-1 vectors (8 digits)", () => {
    expect(hotp(key, Math.floor(59 / 30), 8)).toBe("94287082");
    expect(hotp(key, Math.floor(1111111109 / 30), 8)).toBe("07081804");
    expect(hotp(key, Math.floor(20000000000 / 30), 8)).toBe("65353130");
  });

  it("round-trips base32 and makes 160-bit secrets", () => {
    expect(base32Decode(base32Encode(key)).equals(key)).toBe(true);
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
  });

  it("accepts the current code and one step of drift, and refuses replays", () => {
    const secret = base32Encode(key);
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    const code = hotp(key, step);
    expect(verifyTotp(secret, code, { now })).toBe(step);
    expect(verifyTotp(secret, hotp(key, step - 1), { now })).toBe(step - 1);
    expect(verifyTotp(secret, hotp(key, step - 2), { now })).toBeNull();
    expect(verifyTotp(secret, code, { now, lastStep: step })).toBeNull(); // already used
    expect(verifyTotp(secret, "12345", { now })).toBeNull();
  });

  it("builds an authenticator URL", () => {
    expect(otpauthUrl("ABC", "anna@onepac.shop")).toBe(
      "otpauth://totp/ONE-PAC%20Admin%3Aanna%40onepac.shop?secret=ABC&issuer=ONE-PAC%20Admin&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("secret box (AES-256-GCM)", () => {
  const secret = "x".repeat(40);
  it("encrypts and decrypts, with a fresh IV each time", () => {
    const a = seal("JBSWY3DPEHPK3PXP", secret);
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(seal("JBSWY3DPEHPK3PXP", secret)).not.toBe(a);
    expect(open(a, secret)).toBe("JBSWY3DPEHPK3PXP");
  });
  it("refuses tampered data, the wrong key and a short AUTH_SECRET", () => {
    const sealed = seal("secret", secret);
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => open(parts.join("."), secret)).toThrow();
    expect(() => open(sealed, "y".repeat(40))).toThrow();
    expect(() => seal("x", "short")).toThrow(/AUTH_SECRET/);
  });
});
