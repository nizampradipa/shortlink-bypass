import { describe, expect, it } from "vitest";
import { extractHtmlMetadata } from "./metadata";
import { analyzeUrlSafety } from "./safety";

describe("analyzeUrlSafety", () => {
  it("returns safe for clean HTTPS domain", async () => {
    const report = await analyzeUrlSafety(
      new URL("https://example.com/docs"),
      "93.184.216.34",
      { safeBrowsingApiKey: "" }
    );
    expect(report.verdict).toBe("safe");
    expect(report.flags).toHaveLength(0);
    expect(report.externalCheck).toBe("unconfigured");
  });

  it("flags HTTP-only as caution", async () => {
    const report = await analyzeUrlSafety(
      new URL("http://example.com/page"),
      "93.184.216.34",
      { safeBrowsingApiKey: "" }
    );
    expect(report.verdict).toBe("caution");
    expect(report.flags.some((f) => f.code === "NO_HTTPS")).toBe(true);
  });

  it("flags punycode, credentials, and deceptive brand subdomains as warning", async () => {
    const report = await analyzeUrlSafety(
      new URL("https://user:pass@paypal.login.xn--exmple-cua.top/verify"),
      "93.184.216.34",
      { safeBrowsingApiKey: "" }
    );
    expect(report.verdict).toBe("warning");
    const codes = report.flags.map((f) => f.code);
    expect(codes).toContain("PUNYCODE_IDN");
    expect(codes).toContain("EMBEDDED_CREDENTIALS");
    expect(codes).toContain("DECEPTIVE_SUBDOMAIN");
    expect(codes).toContain("SUSPICIOUS_TLD");
  });
});

describe("extractHtmlMetadata", () => {
  it("extracts Open Graph and fallback HTML metadata safely", () => {
    const html = `
      <html>
        <head>
          <title>Fallback Title</title>
          <meta property="og:title" content="  OG   Title  " />
          <meta name="description" content="Page description text." />
          <meta property="og:image" content="/images/card.png" />
          <link rel="icon" href="/assets/icon.svg" />
        </head>
        <body><script>alert('xss')</script></body>
      </html>
    `;

    const meta = extractHtmlMetadata(html, new URL("https://example.com/post/1"));
    expect(meta.title).toBe("OG Title");
    expect(meta.description).toBe("Page description text.");
    expect(meta.image).toBe("https://example.com/images/card.png");
    expect(meta.favicon).toBe("https://example.com/assets/icon.svg");
  });
});
