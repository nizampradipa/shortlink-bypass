import { describe, expect, it } from "vitest";
import {
  assertSafeHost,
  isPrivateOrReservedIp,
  normalizeAndValidateUrl,
} from "./ssrf";
import { AppError } from "./types";

describe("normalizeAndValidateUrl", () => {
  it("prepends https:// when scheme is omitted", () => {
    const url = normalizeAndValidateUrl("bit.ly/abc123");
    expect(url.href).toBe("https://bit.ly/abc123");
  });

  it("blocks non-http/https protocols", () => {
    expect(() => normalizeAndValidateUrl("javascript:alert(1)")).toThrow(AppError);
    expect(() => normalizeAndValidateUrl("file:///etc/passwd")).toThrow(AppError);
    expect(() => normalizeAndValidateUrl("ftp://example.com/file")).toThrow(AppError);
  });

  it("rejects empty input", () => {
    expect(() => normalizeAndValidateUrl("   ")).toThrow(AppError);
  });
});

describe("isPrivateOrReservedIp", () => {
  it("flags private, loopback, and metadata IPv4 ranges", () => {
    expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("172.16.5.1")).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.1")).toBe(true);
    expect(isPrivateOrReservedIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
  });

  it("flags private and loopback IPv6 ranges including IPv4-mapped", () => {
    expect(isPrivateOrReservedIp("::1")).toBe(true);
    expect(isPrivateOrReservedIp("fc00::1")).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:192.168.0.1")).toBe(true);
  });

  it("allows public IPv4 and IPv6 addresses", () => {
    expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
    expect(isPrivateOrReservedIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });
});

describe("assertSafeHost", () => {
  it("blocks localhost and .local hostnames", async () => {
    await expect(assertSafeHost(new URL("http://localhost:3000"))).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
    await expect(assertSafeHost(new URL("http://printer.local"))).rejects.toMatchObject({
      code: "SSRF_BLOCKED",
    });
  });

  it("blocks domains that resolve to a private IP", async () => {
    const mockLookup = async () => [{ address: "127.0.0.1", family: 4 }];
    await expect(
      assertSafeHost(new URL("https://evil.example.com"), mockLookup)
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
  });

  it("allows domains resolving to a public IP", async () => {
    const mockLookup = async () => [{ address: "93.184.216.34", family: 4 }];
    const ip = await assertSafeHost(new URL("https://example.com"), mockLookup);
    expect(ip).toBe("93.184.216.34");
  });
});
