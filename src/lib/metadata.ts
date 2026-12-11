import * as cheerio from "cheerio";
import { DEFAULT_USER_AGENT } from "./resolver";
import { PagePreview } from "./types";

const MAX_HTML_BYTES = 256 * 1024; // 256 KB cap

export interface MetadataOptions {
  timeoutMs?: number;
  maxBytes?: number;
  fetchFn?: typeof fetch;
}

function cleanText(value: string | undefined | null, maxLen: number): string | null {
  if (!value) return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

function resolveHttpAsset(
  rawHref: string | undefined | null,
  baseUrl: URL
): string | null {
  if (!rawHref) return null;
  try {
    const resolved = new URL(rawHref.trim(), baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

async function readBoundedText(
  response: Response,
  maxBytes: number
): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

export function extractHtmlMetadata(html: string, baseUrl: URL): {
  title: string | null;
  description: string | null;
  image: string | null;
  favicon: string | null;
} {
  const $ = cheerio.load(html);

  const rawTitle =
    $('meta[property="og:title"]').attr("content") ||
    $('meta[name="twitter:title"]').attr("content") ||
    $("title").first().text();

  const rawDescription =
    $('meta[property="og:description"]').attr("content") ||
    $('meta[name="twitter:description"]').attr("content") ||
    $('meta[name="description"]').attr("content");

  const rawImage =
    $('meta[property="og:image"]').attr("content") ||
    $('meta[name="twitter:image"]').attr("content");

  const rawFavicon =
    $('link[rel="icon"]').attr("href") ||
    $('link[rel="shortcut icon"]').attr("href") ||
    $('link[rel="apple-touch-icon"]').attr("href") ||
    "/favicon.ico";

  return {
    title: cleanText(rawTitle, 200),
    description: cleanText(rawDescription, 320),
    image: resolveHttpAsset(rawImage, baseUrl),
    favicon: resolveHttpAsset(rawFavicon, baseUrl),
  };
}

export async function fetchPagePreview(
  finalUrl: URL,
  options: MetadataOptions = {}
): Promise<PagePreview> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxBytes = options.maxBytes ?? MAX_HTML_BYTES;
  const fetchFn = options.fetchFn ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(finalUrl.href, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
      },
    });

    const rawContentType = response.headers.get("content-type");
    const contentType = rawContentType ? rawContentType.split(";")[0].trim() : null;
    const rawLen = response.headers.get("content-length");
    const contentLength =
      rawLen && /^\d+$/.test(rawLen) ? Number(rawLen) : null;

    if (
      !contentType ||
      (!contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml"))
    ) {
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      return {
        contentType,
        contentLength,
        title: null,
        description: null,
        image: null,
        favicon: null,
      };
    }

    const html = await readBoundedText(response, maxBytes);
    const meta = extractHtmlMetadata(html, finalUrl);

    return {
      contentType,
      contentLength,
      ...meta,
    };
  } catch (err) {
    const reason =
      err instanceof Error && err.name === "AbortError"
        ? "Preview fetch timed out."
        : "Destination blocked or could not return preview metadata.";
    return {
      contentType: null,
      contentLength: null,
      title: null,
      description: null,
      image: null,
      favicon: null,
      error: reason,
    };
  } finally {
    clearTimeout(timer);
  }
}
