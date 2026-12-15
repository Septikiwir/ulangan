import { describe, it, expect } from "vitest";
import { validateTargetUrl, isPrivateOrReservedIp } from "./link-security";

describe("validateTargetUrl (HTTPS + anti-XSS/SSRF)", () => {

  it("rejects dangerous schemes like javascript:, data:, file:, and plain http:", () => {
    expect(validateTargetUrl("javascript:alert(1)").valid).toBe(false);
    expect(validateTargetUrl("file:///etc/passwd").valid).toBe(false);
    expect(validateTargetUrl("data:text/html,<h1>x</h1>").valid).toBe(false);
    expect(
      validateTargetUrl("http://docs.google.com/forms/d/123").valid
    ).toBe(false);
  });

  it("rejects localhost, loopback, and private network literal IPs", () => {
    expect(validateTargetUrl("https://localhost/exam").valid).toBe(false);
    expect(validateTargetUrl("https://127.0.0.1/exam").valid).toBe(false);
    expect(validateTargetUrl("https://10.0.0.5/exam").valid).toBe(false);
    expect(validateTargetUrl("https://192.168.1.1/exam").valid).toBe(false);
    expect(validateTargetUrl("https://169.254.169.254/latest").valid).toBe(false);
    expect(validateTargetUrl("https://[::1]/exam").valid).toBe(false);
  });

  it("accepts any public HTTPS domain (no allowlist)", () => {
    expect(validateTargetUrl("https://quizizz.com/join/123").valid).toBe(true);
    expect(validateTargetUrl("https://forms.office.com/r/abc").valid).toBe(true);
  });

  it("accepts valid HTTPS URL and rejects embedded credentials", () => {
    const withCreds = validateTargetUrl(
      "https://user:pass@docs.google.com/forms/d/e/1FAIpQLSc"
    );
    expect(withCreds.valid).toBe(false);

    const ok = validateTargetUrl(
      "https://docs.google.com/forms/d/e/1FAIpQLSc/viewform"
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
