import { describe, it, expect } from "vitest";
import {
  validateTargetUrl,
  isPrivateOrReservedIp,
  isDomainAllowed,
} from "./link-security";

describe("validateTargetUrl (HTTPS + allowlist + anti-XSS/SSRF)", () => {
  const allowlist = ["docs.google.com", "forms.gle", "quizizz.com"];

  it("rejects dangerous schemes like javascript:, data:, file:, and plain http:", () => {
    expect(validateTargetUrl("javascript:alert(1)", allowlist).valid).toBe(false);
    expect(validateTargetUrl("file:///etc/passwd", allowlist).valid).toBe(false);
    expect(validateTargetUrl("data:text/html,<h1>x</h1>", allowlist).valid).toBe(false);
    expect(
      validateTargetUrl("http://docs.google.com/forms/d/123", allowlist).valid
    ).toBe(false);
  });

  it("rejects localhost, loopback, and private network literal IPs", () => {
    expect(validateTargetUrl("https://localhost/exam", allowlist).valid).toBe(false);
    expect(validateTargetUrl("https://127.0.0.1/exam", allowlist).valid).toBe(false);
    expect(validateTargetUrl("https://10.0.0.5/exam", allowlist).valid).toBe(false);
    expect(validateTargetUrl("https://192.168.1.1/exam", allowlist).valid).toBe(false);
    expect(validateTargetUrl("https://169.254.169.254/latest", allowlist).valid).toBe(false);
    expect(validateTargetUrl("https://[::1]/exam", allowlist).valid).toBe(false);
  });

  it("rejects lookalike suffix domains not matching exact or valid subdomain", () => {
    expect(isDomainAllowed("evil-docs.google.com", allowlist)).toBe(false);
    expect(isDomainAllowed("docs.google.com.evil.com", allowlist)).toBe(false);
    expect(isDomainAllowed("forms.quizizz.com", allowlist)).toBe(true);
    expect(isDomainAllowed("DOCS.GOOGLE.COM", allowlist)).toBe(true);
  });

  it("accepts valid HTTPS URL on allowlisted domain and strips embedded credentials", () => {
    const withCreds = validateTargetUrl(
      "https://user:pass@docs.google.com/forms/d/e/1FAIpQLSc",
      allowlist
    );
    expect(withCreds.valid).toBe(false);

    const ok = validateTargetUrl(
      "https://docs.google.com/forms/d/e/1FAIpQLSc/viewform",
      allowlist
    );
    expect(ok).toEqual({
      valid: true,
      normalizedUrl: "https://docs.google.com/forms/d/e/1FAIpQLSc/viewform",
      hostname: "docs.google.com",
    });
  });

  it("classifies private, link-local, loopback, and CGNAT IPv4/IPv6 ranges accurately", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.20.30.40")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("172.31.255.254")).toBe(true);
    expect(isPrivateOrReservedIp("172.32.0.1")).toBe(false);
    expect(isPrivateOrReservedIp("192.168.100.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
  });
});
