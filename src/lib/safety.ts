import net from "node:net";
import { SafetyFlag, SafetyReport } from "./types";

const HIGH_ABUSE_TLDS = new Set([
  "zip",
  "mov",
  "tk",
  "ml",
  "ga",
  "cf",
  "gq",
  "top",
  "xyz",
  "click",
  "work",
  "country",
  "kim",
  "men",
]);

const BRAND_KEYWORDS = [
  "paypal",
  "google",
  "apple",
  "microsoft",
  "amazon",
  "netflix",
  "facebook",
  "instagram",
  "whatsapp",
  "telegram",
  "chase",
  "wellsfargo",
  "bankofamerica",
  "coinbase",
  "binance",
  "steam",
  "discord",
  "dropbox",
];

export interface SafetyOptions {
  safeBrowsingApiKey?: string;
  fetchFn?: typeof fetch;
}

function extractTld(hostname: string): string {
  const bare = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(bare) !== 0) return "";
  const parts = bare.split(".").filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1].toLowerCase() : "";
}

async function checkSafeBrowsing(
  url: string,
  apiKey: string,
  fetchFn: typeof fetch
): Promise<{ status: "clean" | "flagged" | "error"; threats: string[] }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const endpoint = `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchFn(endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: {
          clientId: "shortlink-inspector-local",
          clientVersion: "0.1.0",
        },
        threatInfo: {
          threatTypes: [
            "MALWARE",
            "SOCIAL_ENGINEERING",
            "UNWANTED_SOFTWARE",
            "POTENTIALLY_HARMFUL_APPLICATION",
          ],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: [{ url }],
        },
      }),
    });

    if (!res.ok) {
      return { status: "error", threats: [] };
    }

    const data = (await res.json()) as {
      matches?: Array<{ threatType?: string }>;
    };

    if (data.matches && data.matches.length > 0) {
      const threats = Array.from(
        new Set(
          data.matches
            .map((m) => m.threatType)
            .filter((t): t is string => Boolean(t))
        )
      );
      return { status: "flagged", threats };
    }

    return { status: "clean", threats: [] };
  } catch {
    return { status: "error", threats: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function analyzeUrlSafety(
  finalUrl: URL,
  resolvedIp: string | null,
  options: SafetyOptions = {}
): Promise<SafetyReport> {
  const flags: SafetyFlag[] = [];
  const hostname = finalUrl.hostname.toLowerCase();
  const bareHost = hostname.replace(/^\[|\]$/g, "");
  const isHttps = finalUrl.protocol === "https:";
  const tld = extractTld(hostname);

  if (!isHttps) {
    flags.push({
      code: "NO_HTTPS",
      severity: "caution",
      message: "Destination uses unencrypted HTTP instead of HTTPS.",
    });
  }

  if (net.isIP(bareHost) !== 0) {
    flags.push({
      code: "RAW_IP_HOST",
      severity: "warning",
      message:
        "Destination points directly to a raw IP address rather than a domain name.",
    });
  }

  if (hostname.includes("xn--")) {
    flags.push({
      code: "PUNYCODE_IDN",
      severity: "warning",
      message:
        "Domain uses Punycode (IDN), which can be used to mimic trusted domains (homograph attack).",
    });
  }

  if (finalUrl.username || finalUrl.password) {
    flags.push({
      code: "EMBEDDED_CREDENTIALS",
      severity: "warning",
      message:
        "URL contains embedded credentials (user@host), a common phishing technique to disguise the real host.",
    });
  }

  const labels = bareHost.split(".").filter(Boolean);
  if (net.isIP(bareHost) === 0 && labels.length >= 5) {
    flags.push({
      code: "EXCESSIVE_SUBDOMAINS",
      severity: "caution",
      message: `Domain has ${labels.length} levels of subdomains, which is unusual for standard sites.`,
    });
  }

  if (net.isIP(bareHost) === 0 && labels.length >= 3) {
    const subdomainPart = labels.slice(0, -2).join(".");
    const rootDomain = labels[labels.length - 2];
    const impersonated = BRAND_KEYWORDS.find(
      (brand) => subdomainPart.includes(brand) && !rootDomain.includes(brand)
    );
    if (impersonated) {
      flags.push({
        code: "DECEPTIVE_SUBDOMAIN",
        severity: "warning",
        message: `Subdomain references "${impersonated}" while the actual root domain is "${labels.slice(-2).join(".")}".`,
      });
    }
  }

  if (tld && HIGH_ABUSE_TLDS.has(tld)) {
    flags.push({
      code: "SUSPICIOUS_TLD",
      severity: "caution",
      message: `Top-level domain ".${tld}" is frequently associated with spam or phishing campaigns.`,
    });
  }

  const apiKey =
    options.safeBrowsingApiKey ?? process.env.SAFE_BROWSING_API_KEY?.trim();
  const fetchFn = options.fetchFn ?? fetch;

  let externalCheck: SafetyReport["externalCheck"] = "unconfigured";
  let externalThreats: string[] | undefined;

  if (apiKey) {
    const sb = await checkSafeBrowsing(finalUrl.href, apiKey, fetchFn);
    externalCheck = sb.status;
    if (sb.status === "flagged") {
      externalThreats = sb.threats;
      flags.push({
        code: "EXTERNAL_BLOCKLIST",
        severity: "warning",
        message: `Flagged by Google Safe Browsing (${sb.threats.join(", ")}).`,
      });
    }
  }

  const hasWarning = flags.some((f) => f.severity === "warning");
  const hasCaution = flags.some((f) => f.severity === "caution");
  const verdict: SafetyReport["verdict"] = hasWarning
    ? "warning"
    : hasCaution
      ? "caution"
      : "safe";

  return {
    verdict,
    https: isHttps,
    hostname,
    tld,
    resolvedIp,
    flags,
    externalCheck,
    ...(externalThreats ? { externalThreats } : {}),
  };
}
