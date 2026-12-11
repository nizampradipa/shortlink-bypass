import { assertSafeHost, LookupFn, normalizeAndValidateUrl } from "./ssrf";
import { AppError, RedirectHop } from "./types";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const HEAD_FALLBACK_STATUSES = new Set([400, 403, 405, 501]);

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; ShortlinkInspector/1.0; +http://localhost)";

export interface ResolverOptions {
  maxHops?: number;
  hopTimeoutMs?: number;
  totalTimeoutMs?: number;
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
}

export interface ChainResolution {
  inputUrl: string;
  finalUrl: URL;
  finalIp: string;
  totalDurationMs: number;
  hops: RedirectHop[];
}

async function cancelBody(res: Response): Promise<void> {
  try {
    if (res.body) {
      await res.body.cancel();
    }
  } catch {
    // Ignore stream cancellation errors
  }
}

export async function resolveRedirectChain(
  rawUrl: string,
  options: ResolverOptions = {}
): Promise<ChainResolution> {
  const maxHops = options.maxHops ?? 15;
  const hopTimeoutMs = options.hopTimeoutMs ?? 5000;
  const totalTimeoutMs = options.totalTimeoutMs ?? 15000;
  const fetchFn = options.fetchFn ?? fetch;
  const lookupFn = options.lookupFn;

  const initialUrl = normalizeAndValidateUrl(rawUrl);
  const startAll = Date.now();
  const visited = new Set<string>();
  const hops: RedirectHop[] = [];

  let currentUrl = initialUrl;
  let currentIp = "";

  for (let hopIndex = 0; hopIndex <= maxHops; hopIndex++) {
    const elapsedTotal = Date.now() - startAll;
    const remainingTotal = totalTimeoutMs - elapsedTotal;
    if (remainingTotal <= 0) {
      throw new AppError(
        "TIMEOUT",
        `Resolution exceeded the total timeout of ${totalTimeoutMs / 1000}s.`,
        504
      );
    }

    visited.add(currentUrl.href);
    currentIp = await assertSafeHost(currentUrl, lookupFn);

    const perHopBudget = Math.min(hopTimeoutMs, remainingTotal);
    const hopStart = Date.now();

    let method: "HEAD" | "GET" = "HEAD";
    let response: Response;

    const doFetch = async (m: "HEAD" | "GET") => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), perHopBudget);
      try {
        return await fetchFn(currentUrl.href, {
          method: m,
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": DEFAULT_USER_AGENT,
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          },
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          throw new AppError(
            "TIMEOUT",
            `Request to "${currentUrl.hostname}" timed out after ${Math.round(perHopBudget / 1000)}s.`,
            504
          );
        }
        throw new AppError(
          "NETWORK_ERROR",
          `Failed to connect to "${currentUrl.hostname}". The server may be unreachable or refused the connection.`,
          502
        );
      } finally {
        clearTimeout(timer);
      }
    };

    response = await doFetch("HEAD");
    await cancelBody(response);

    if (
      HEAD_FALLBACK_STATUSES.has(response.status) ||
      (REDIRECT_STATUSES.has(response.status) && !response.headers.get("location"))
    ) {
      method = "GET";
      response = await doFetch("GET");
      await cancelBody(response);
    }

    const durationMs = Date.now() - hopStart;
    const rawLocation = response.headers.get("location");
    const isRedirect = REDIRECT_STATUSES.has(response.status) && Boolean(rawLocation);

    let nextUrl: URL | null = null;
    if (isRedirect && rawLocation) {
      try {
        nextUrl = new URL(rawLocation, currentUrl);
      } catch {
        throw new AppError(
          "NETWORK_ERROR",
          `Server at "${currentUrl.hostname}" returned a malformed redirect Location header.`,
          502
        );
      }

      if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
        throw new AppError(
          "BLOCKED_PROTOCOL",
          `Redirect targeted an unsupported protocol "${nextUrl.protocol}".`,
          400
        );
      }
    }

    hops.push({
      index: hopIndex,
      url: currentUrl.href,
      host: currentUrl.hostname,
      status: response.status,
      location: nextUrl ? nextUrl.href : null,
      durationMs,
      method,
    });

    if (!nextUrl) {
      return {
        inputUrl: initialUrl.href,
        finalUrl: currentUrl,
        finalIp: currentIp,
        totalDurationMs: Date.now() - startAll,
        hops,
      };
    }

    if (visited.has(nextUrl.href)) {
      throw new AppError(
        "REDIRECT_LOOP",
        `Redirect loop detected involving "${nextUrl.href}".`,
        422
      );
    }

    if (hopIndex === maxHops) {
      throw new AppError(
        "MAX_HOPS_EXCEEDED",
        `Exceeded maximum redirect depth (${maxHops} hops). Last target: "${nextUrl.href}".`,
        422
      );
    }

    currentUrl = nextUrl;
  }

  throw new AppError(
    "MAX_HOPS_EXCEEDED",
    `Exceeded maximum redirect depth (${maxHops} hops).`,
    422
  );
}
