import { NextResponse } from "next/server";
import { fetchPagePreview } from "@/lib/metadata";
import { resolveRedirectChain } from "@/lib/resolver";
import { analyzeUrlSafety } from "@/lib/safety";
import { AppError, ResolveResult } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body.", code: "INVALID_URL" },
      { status: 400 }
    );
  }

  const rawUrl =
    typeof body === "object" &&
    body !== null &&
    "url" in body &&
    typeof (body as { url?: unknown }).url === "string"
      ? (body as { url: string }).url
      : "";

  try {
    const chain = await resolveRedirectChain(rawUrl);

    const [safety, preview] = await Promise.all([
      analyzeUrlSafety(chain.finalUrl, chain.finalIp),
      fetchPagePreview(chain.finalUrl),
    ]);

    const warnings: string[] = [];
    if (preview.error) {
      warnings.push(preview.error);
    }

    const result: ResolveResult = {
      inputUrl: chain.inputUrl,
      finalUrl: chain.finalUrl.href,
      totalDurationMs: chain.totalDurationMs,
      hops: chain.hops,
      safety,
      preview,
      warnings,
    };

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }

    return NextResponse.json(
      {
        error: "An unexpected error occurred while resolving the URL.",
        code: "NETWORK_ERROR",
      },
      { status: 500 }
    );
  }
}
