export type ErrorCode =
  | "INVALID_URL"
  | "BLOCKED_PROTOCOL"
  | "SSRF_BLOCKED"
  | "DNS_ERROR"
  | "REDIRECT_LOOP"
  | "MAX_HOPS_EXCEEDED"
  | "TIMEOUT"
  | "NETWORK_ERROR";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;

  constructor(code: ErrorCode, message: string, statusCode = 400) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface RedirectHop {
  index: number;
  url: string;
  host: string;
  status: number;
  location: string | null;
  durationMs: number;
  method: "HEAD" | "GET";
}

export type FlagSeverity = "info" | "caution" | "warning";

export interface SafetyFlag {
  code: string;
  severity: FlagSeverity;
  message: string;
}

export interface SafetyReport {
  verdict: "safe" | "caution" | "warning";
  https: boolean;
  hostname: string;
  tld: string;
  resolvedIp: string | null;
  flags: SafetyFlag[];
  externalCheck: "unconfigured" | "clean" | "flagged" | "error";
  externalThreats?: string[];
}

export interface PagePreview {
  contentType: string | null;
  contentLength: number | null;
  title: string | null;
  description: string | null;
  image: string | null;
  favicon: string | null;
  error?: string;
}

export interface ResolveResult {
  inputUrl: string;
  finalUrl: string;
  totalDurationMs: number;
  hops: RedirectHop[];
  safety: SafetyReport;
  preview: PagePreview;
  warnings: string[];
}
