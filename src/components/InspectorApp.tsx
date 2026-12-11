"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  X,
} from "lucide-react";
import type { RedirectHop, ResolveResult, SafetyReport } from "@/lib/types";

interface ApiErrorResponse {
  error: string;
  code?: string;
}

const EXAMPLE_LINKS = [
  "https://bit.ly/3xExample",
  "https://tinyurl.com/yc8example",
  "https://t.co/example",
];

function formatBytes(bytes: number | null): string | null {
  if (bytes === null || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusPillClasses(status: number): string {
  if (status >= 300 && status < 400) {
    return "bg-indigo-50 text-indigo-700 ring-indigo-200";
  }
  if (status >= 200 && status < 300) {
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  }
  if (status >= 400 && status < 500) {
    return "bg-amber-50 text-amber-800 ring-amber-200";
  }
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

function verdictMeta(verdict: SafetyReport["verdict"]) {
  switch (verdict) {
    case "safe":
      return {
        label: "No Risk Flags",
        badgeClass: "bg-emerald-50 text-emerald-800 ring-emerald-200",
        Icon: ShieldCheck,
        iconClass: "text-emerald-600",
      };
    case "caution":
      return {
        label: "Caution",
        badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
        Icon: ShieldQuestion,
        iconClass: "text-amber-600",
      };
    case "warning":
      return {
        label: "High Risk",
        badgeClass: "bg-rose-50 text-rose-800 ring-rose-200",
        Icon: ShieldAlert,
        iconClass: "text-rose-600",
      };
  }
}

function HighlightedUrl({ url }: { url: string }) {
  try {
    const parsed = new URL(url);
    const rest = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return (
      <span className="break-all font-mono text-sm leading-relaxed sm:text-[15px]">
        <span className="text-slate-400">{parsed.protocol}//</span>
        <span className="font-semibold text-slate-900">{parsed.host}</span>
        <span className="text-slate-600">{rest === "/" ? "" : rest}</span>
      </span>
    );
  } catch {
    return <span className="break-all font-mono text-sm text-slate-800">{url}</span>;
  }
}

function HopRow({ hop, isLast }: { hop: RedirectHop; isLast: boolean }) {
  return (
    <li className="relative flex gap-3.5 pb-5 last:pb-0">
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute left-[13px] top-7 bottom-0 w-px bg-slate-200"
        />
      )}
      <div
        className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ${
          isLast
            ? "bg-slate-900 text-white ring-slate-900"
            : "bg-white text-slate-600 ring-slate-200"
        }`}
      >
        {hop.index + 1}
      </div>
      <div className="min-w-0 flex-1 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-xs font-semibold ring-1 ${statusPillClasses(hop.status)}`}
            >
              {hop.status}
            </span>
            <span className="text-xs font-semibold text-slate-800">
              {hop.host}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
              {hop.method}
            </span>
          </div>
          <span className="font-mono text-xs text-slate-400">
            {hop.durationMs} ms
          </span>
        </div>
        <p className="mt-1.5 break-all font-mono text-xs text-slate-500">
          {hop.url}
        </p>
        {hop.location && (
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-indigo-600">
            <ArrowDown className="h-3 w-3 shrink-0" />
            <span className="truncate font-mono">Redirects to next hop</span>
          </div>
        )}
      </div>
    </li>
  );
}

export function InspectorApp() {
  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ResolveResult | null>(null);
  const [error, setError] = useState<ApiErrorResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleResolve(e?: React.FormEvent, overrideUrl?: string) {
    e?.preventDefault();
    const target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
      });

      const data = await res.json();
      if (!res.ok) {
        setResult(null);
        setError({
          error: data.error || "Failed to resolve URL.",
          code: data.code,
        });
      } else {
        setResult(data as ResolveResult);
      }
    } catch {
      setResult(null);
      setError({
        error: "Could not reach the local resolver API. Make sure the server is running.",
        code: "NETWORK_ERROR",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text.trim());
        inputRef.current?.focus();
      }
    } catch {
      inputRef.current?.focus();
    }
  }

  async function handleCopyFinalUrl() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.finalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS LAN origins
    }
  }

  function handleReset() {
    setUrlInput("");
    setResult(null);
    setError(null);
    setCopied(false);
    inputRef.current?.focus();
  }

  const verdict = result ? verdictMeta(result.safety.verdict) : null;
  const redirectCount = result ? Math.max(0, result.hops.length - 1) : 0;

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col px-4 py-8 sm:px-6 sm:py-12">
      {/* Header */}
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
            <Link2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
              Shortlink Inspector
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Local URL unshortener, redirect-chain viewer &amp; safety preview
            </p>
          </div>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Local Only
        </span>
      </header>

      {/* URL Input Form */}
      <section aria-label="URL input">
        <form
          onSubmit={handleResolve}
          className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition-shadow focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex flex-1 items-center">
              <Globe className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste a shortlink (e.g. bit.ly/..., tinyurl.com/..., t.co/...)"
                className="w-full rounded-xl bg-transparent py-3 pl-10 pr-9 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none"
                aria-label="Shortened URL"
              />
              {urlInput && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="absolute right-2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  title="Clear input"
                  aria-label="Clear input"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 px-1 pb-1 sm:p-0">
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:flex-none"
                title="Paste from clipboard"
              >
                <ClipboardPaste className="h-4 w-4" />
                <span>Paste</span>
              </button>
              <button
                type="submit"
                disabled={loading || !urlInput.trim()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Inspecting…</span>
                  </>
                ) : (
                  <>
                    <span>Resolve</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Main Content Area */}
      <main className="mt-6 flex-1 space-y-5">
        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-4 animate-pulse" aria-live="polite">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="h-4 w-36 rounded bg-slate-200" />
              <div className="mt-3 h-6 w-3/4 rounded bg-slate-200" />
              <div className="mt-4 flex gap-2">
                <div className="h-9 w-28 rounded-lg bg-slate-200" />
                <div className="h-9 w-28 rounded-lg bg-slate-200" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-40 rounded-2xl border border-slate-200 bg-white p-5" />
              <div className="h-40 rounded-2xl border border-slate-200 bg-white p-5" />
            </div>
          </div>
        )}

        {/* Error Banner */}
        {!loading && error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50/80 p-5 text-rose-900"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold">Unable to Resolve URL</h2>
                  {error.code && (
                    <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-medium text-rose-700">
                      {error.code}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-rose-800">{error.error}</p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Idle State */}
        {!loading && !error && !result && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-800">
              Reveal where any shortlink really goes
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
              Paste a shortened URL above to trace every HTTP redirect hop,
              check local security heuristics, and preview destination metadata
              before opening it.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
              <span>Supported formats:</span>
              {EXAMPLE_LINKS.map((sample) => (
                <span
                  key={sample}
                  className="rounded-md bg-slate-100 px-2 py-1 font-mono text-slate-600"
                >
                  {sample}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Result View */}
        {!loading && result && verdict && (
          <div className="space-y-5">
            {/* Final Destination Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Final Destination
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs text-slate-500">
                    {redirectCount === 0
                      ? "Direct link (no redirects)"
                      : `${redirectCount} redirect ${redirectCount === 1 ? "hop" : "hops"}`}
                  </span>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="font-mono text-xs text-slate-500">
                    {result.totalDurationMs} ms
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ${verdict.badgeClass}`}
                >
                  <verdict.Icon className={`h-3.5 w-3.5 ${verdict.iconClass}`} />
                  {verdict.label}
                </span>
              </div>

              <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                <HighlightedUrl url={result.finalUrl} />
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyFinalUrl}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copy URL</span>
                    </>
                  )}
                </button>

                <a
                  href={result.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="h-4 w-4 text-slate-400" />
                </a>
              </div>
            </section>

            {/* Safety + Preview Grid */}
            <div className="grid gap-5 sm:grid-cols-2">
              {/* Safety & Domain Info Card */}
              <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Safety &amp; Domain Info
                </h2>

                <dl className="mt-3.5 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Connection</dt>
                    <dd className="inline-flex items-center gap-1.5 font-medium">
                      {result.safety.https ? (
                        <>
                          <Lock className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-700">HTTPS</span>
                        </>
                      ) : (
                        <>
                          <LockOpen className="h-3.5 w-3.5 text-amber-600" />
                          <span className="text-amber-700">HTTP (Unencrypted)</span>
                        </>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Hostname</dt>
                    <dd className="truncate font-mono text-xs font-medium text-slate-800">
                      {result.safety.hostname}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">Resolved IP</dt>
                    <dd className="font-mono text-xs text-slate-700">
                      {result.safety.resolvedIp ?? "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500">External Check</dt>
                    <dd className="text-xs font-medium text-slate-600">
                      {result.safety.externalCheck === "unconfigured" &&
                        "Local heuristics only"}
                      {result.safety.externalCheck === "clean" && (
                        <span className="text-emerald-700">
                          Safe Browsing: Clean
                        </span>
                      )}
                      {result.safety.externalCheck === "flagged" && (
                        <span className="text-rose-700">
                          Safe Browsing: Flagged
                        </span>
                      )}
                      {result.safety.externalCheck === "error" && (
                        <span className="text-amber-700">
                          Safe Browsing unavailable
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                {/* Flags List */}
                <div className="mt-4 border-t border-slate-100 pt-3.5">
                  {result.safety.flags.length === 0 ? (
                    <p className="flex items-center gap-2 text-xs text-emerald-700">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      No suspicious URL patterns detected by local heuristics.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {result.safety.flags.map((flag) => (
                        <li
                          key={flag.code}
                          className={`rounded-lg px-2.5 py-2 text-xs leading-snug ${
                            flag.severity === "warning"
                              ? "bg-rose-50 text-rose-800"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {flag.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {/* Page Preview Card */}
              <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Destination Preview
                </h2>

                {result.preview.error ? (
                  <div className="mt-3.5 flex flex-1 flex-col justify-center rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                    <p className="font-medium text-slate-700">
                      Preview unavailable
                    </p>
                    <p className="mt-1">{result.preview.error}</p>
                  </div>
                ) : result.preview.title || result.preview.description ? (
                  <div className="mt-3.5 flex flex-1 flex-col">
                    {result.preview.image && (
                      <div className="mb-3 overflow-hidden rounded-xl border border-slate-100 bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={result.preview.image}
                          alt=""
                          className="h-32 w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}
                    <div className="flex items-start gap-2">
                      {result.preview.favicon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={result.preview.favicon}
                          alt=""
                          className="mt-0.5 h-4 w-4 shrink-0 rounded-xs"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <h3 className="line-clamp-2 text-sm font-semibold text-slate-900">
                        {result.preview.title ?? result.safety.hostname}
                      </h3>
                    </div>
                    {result.preview.description && (
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                        {result.preview.description}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-3.5 flex flex-1 flex-col justify-center rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
                    <div className="flex items-center gap-2 font-medium text-slate-800">
                      <FileText className="h-4 w-4 text-slate-400" />
                      <span>
                        {result.preview.contentType ?? "Non-HTML resource"}
                      </span>
                    </div>
                    {formatBytes(result.preview.contentLength) && (
                      <p className="mt-1 text-slate-500">
                        Size: {formatBytes(result.preview.contentLength)}
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Redirect Chain Timeline */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Redirect Chain ({result.hops.length}{" "}
                  {result.hops.length === 1 ? "step" : "steps"})
                </h2>
                <span className="font-mono text-xs text-slate-400">
                  Total: {result.totalDurationMs} ms
                </span>
              </div>

              <ol>
                {result.hops.map((hop, idx) => (
                  <HopRow
                    key={`${hop.index}-${hop.url}`}
                    hop={hop}
                    isLast={idx === result.hops.length - 1}
                  />
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-10 border-t border-slate-200/80 pt-4 text-center text-xs text-slate-400">
        Runs locally on your machine · SSRF-protected · No analytics or tracking
      </footer>
    </div>
  );
}
