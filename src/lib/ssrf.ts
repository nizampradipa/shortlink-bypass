import dns from "node:dns/promises";
import net from "node:net";
import { AppError } from "./types";

export type LookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

const defaultLookup: LookupFn = async (hostname) => {
  return dns.lookup(hostname, { all: true });
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
]);

export function normalizeAndValidateUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AppError("INVALID_URL", "Please enter a URL to inspect.", 400);
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new AppError(
      "INVALID_URL",
      "The provided input is not a valid URL.",
      400
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AppError(
      "BLOCKED_PROTOCOL",
      `Unsupported protocol "${parsed.protocol}". Only http:// and https:// URLs are allowed.`,
      400
    );
  }

  if (!parsed.hostname) {
    throw new AppError("INVALID_URL", "URL is missing a valid hostname.", 400);
  }

  return parsed;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => {
    if (!/^\d+$/.test(p)) return NaN;
    return Number(p);
  });
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = parseIpv4(ip);
  if (!octets) return true;
  const [a, b] = octets;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)

  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").toLowerCase();
  const zoneStripped = ip.split("%")[0];

  const version = net.isIP(zoneStripped);
  if (version === 4) {
    return isPrivateOrReservedIpv4(zoneStripped);
  }
  if (version !== 6) {
    return true;
  }

  // Unspecified or loopback
  if (zoneStripped === "::" || zoneStripped === "::1") return true;

  // IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (zoneStripped.startsWith("::ffff:")) {
    const mapped = zoneStripped.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) {
      return isPrivateOrReservedIpv4(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }

  // Unique local addresses (fc00::/7 -> fc.. or fd..)
  if (zoneStripped.startsWith("fc") || zoneStripped.startsWith("fd")) {
    return true;
  }

  // Link-local (fe80::/10 -> fe8, fe9, fea, feb)
  if (/^fe[89ab]/.test(zoneStripped)) {
    return true;
  }

  // Multicast (ff00::/8)
  if (zoneStripped.startsWith("ff")) {
    return true;
  }

  return false;
}

export async function assertSafeHost(
  url: URL,
  lookupFn: LookupFn = defaultLookup
): Promise<string> {
  const hostname = url.hostname.toLowerCase();
  const bareHost = hostname.replace(/^\[|\]$/g, "");

  if (
    BLOCKED_HOSTNAMES.has(bareHost) ||
    bareHost.endsWith(".localhost") ||
    bareHost.endsWith(".local") ||
    bareHost.endsWith(".internal")
  ) {
    throw new AppError(
      "SSRF_BLOCKED",
      `Access to local/internal host "${url.hostname}" is blocked for security.`,
      403
    );
  }

  if (net.isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new AppError(
        "SSRF_BLOCKED",
        `Access to private or reserved IP "${bareHost}" is blocked for security.`,
        403
      );
    }
    return bareHost;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(bareHost);
  } catch {
    throw new AppError(
      "DNS_ERROR",
      `Could not resolve domain "${url.hostname}". Check that the URL is spelled correctly.`,
      502
    );
  }

  if (!records || records.length === 0) {
    throw new AppError(
      "DNS_ERROR",
      `No DNS records found for "${url.hostname}".`,
      502
    );
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new AppError(
        "SSRF_BLOCKED",
        `Domain "${url.hostname}" resolves to a private or reserved IP (${record.address}) and was blocked.`,
        403
      );
    }
  }

  return records[0].address;
}
