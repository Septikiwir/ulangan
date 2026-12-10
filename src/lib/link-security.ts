import dns from "node:dns/promises";
import net from "node:net";

export type UrlValidationResult =
  | { valid: true; normalizedUrl: string; hostname: string }
  | { valid: false; error: string };

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.goog",
]);

function ipv4ToInt(ip: string): number {
  return ip
    .split(".")
    .reduce((acc, octet) => ((acc << 8) + Number(octet)) >>> 0, 0);
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to loopback, private,
 * link-local, CGNAT, multicast, or unspecified space to prevent SSRF.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const n = ipv4ToInt(ip);
    const inRange = (start: string, maskBits: number) => {
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (n & mask) === (ipv4ToInt(start) & mask);
    };
    return (
      inRange("0.0.0.0", 8) ||
      inRange("10.0.0.0", 8) ||
      inRange("100.64.0.0", 10) ||
      inRange("127.0.0.0", 8) ||
      inRange("169.254.0.0", 16) ||
      inRange("172.16.0.0", 12) ||
      inRange("192.0.0.0", 24) ||
      inRange("192.0.2.0", 24) ||
      inRange("192.168.0.0", 16) ||
      inRange("198.18.0.0", 15) ||
      inRange("198.51.100.0", 24) ||
      inRange("203.0.113.0", 24) ||
      inRange("224.0.0.0", 4) ||
      inRange("240.0.0.0", 4)
    );
  }

  if (version === 6) {
    const normalized = ip.split("%")[0];
    if (normalized === "::" || normalized === "::1") return true;
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA fc00::/7
    if (
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb")
    ) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith("ff")) return true; // multicast
    return false;
  }

  return true;
}

export function isDomainAllowed(hostname: string, allowlist: string[]): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!host) return false;

  return allowlist.some((entry) => {
    const clean = entry.trim().toLowerCase().replace(/^\*\./, "").replace(/\.+$/, "");
    if (!clean) return false;
    return host === clean || host.endsWith(`.${clean}`);
  });
}

export function validateTargetUrl(
  rawUrl: string,
  allowlist: string[]
): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "URL ujian wajib diisi." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Format URL tidak valid." };
  }

  if (parsed.protocol !== "https:") {
    return {
      valid: false,
      error: "URL ujian wajib menggunakan protokol HTTPS yang aman.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: "URL tidak boleh mengandung kredensial username/password.",
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    return { valid: false, error: "Hostname URL tidak valid." };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return {
      valid: false,
      error: "Hostname internal atau localhost tidak diizinkan.",
    };
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return {
        valid: false,
        error: "Alamat IP internal/privat tidak diizinkan.",
      };
    }
    if (!isDomainAllowed(hostname, allowlist)) {
      return {
        valid: false,
        error: "Alamat IP langsung tidak termasuk dalam daftar domain yang diizinkan.",
      };
    }
  }

  if (allowlist.length > 0 && !isDomainAllowed(hostname, allowlist)) {
    return {
      valid: false,
      error: `Domain "${hostname}" belum terdaftar pada allowlist sekolah.`,
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

export interface LinkProbeResult {
  reachable: boolean;
  statusCode?: number;
  message: string;
}

/**
 * Performs an SSRF-safe server-side reachability check:
 * validates HTTPS + allowlist, resolves DNS first, verifies all resolved IPs are public,
 * and avoids following automatic redirects.
 */
export async function probeTargetUrlSafe(
  rawUrl: string,
  allowlist: string[]
): Promise<LinkProbeResult> {
  const check = validateTargetUrl(rawUrl, allowlist);
  if (!check.valid) {
    return { reachable: false, message: check.error };
  }

  try {
    if (net.isIP(check.hostname) === 0) {
      const records = await dns.lookup(check.hostname, { all: true });
      if (records.length === 0) {
        return { reachable: false, message: "Domain tidak dapat di-resolve oleh DNS." };
      }
      for (const rec of records) {
        if (isPrivateOrReservedIp(rec.address)) {
          return {
            reachable: false,
            message: "Domain mengarah ke alamat IP internal yang diblokir (SSRF protection).",
          };
        }
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(check.normalizedUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "PortalUjianSekolah-LinkChecker/1.0" },
      });
      if (res.status >= 200 && res.status < 400) {
        return {
          reachable: true,
          statusCode: res.status,
          message: `Link valid dan merespons (HTTP ${res.status}).`,
        };
      }
      // Some platforms (e.g. Google Forms) reject HEAD with 405; try minimal GET
      if (res.status === 405 || res.status === 403) {
        const getRes = await fetch(check.normalizedUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: { "User-Agent": "PortalUjianSekolah-LinkChecker/1.0" },
        });
        const ok = getRes.status >= 200 && getRes.status < 400;
        return {
          reachable: ok,
          statusCode: getRes.status,
          message: ok
            ? `Link valid dan dapat dijangkau (HTTP ${getRes.status}).`
            : `Server tujuan mengembalikan HTTP ${getRes.status}.`,
        };
      }
      return {
        reachable: false,
        statusCode: res.status,
        message: `Server tujuan mengembalikan status HTTP ${res.status}.`,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal menghubungi URL tujuan.";
    return {
      reachable: false,
      message: `Format & domain valid, namun server belum dapat menjangkau URL: ${msg}`,
    };
  }
}
