import { describe, expect, it } from "vitest";
import { resolveRedirectChain } from "./resolver";

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];

describe("resolveRedirectChain", () => {
  it("follows multi-hop redirects and resolves relative Location headers", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://bit.ly/test") {
        return new Response(null, {
          status: 301,
          headers: { location: "https://mid.example.com/step1" },
        });
      }
      if (url === "https://mid.example.com/step1") {
        return new Response(null, {
          status: 302,
          headers: { location: "/final-page?ref=ok" },
        });
      }
      return new Response(null, { status: 200 });
    };

    const result = await resolveRedirectChain("bit.ly/test", {
      fetchFn: mockFetch,
      lookupFn: publicLookup,
    });

    expect(result.finalUrl.href).toBe("https://mid.example.com/final-page?ref=ok");
    expect(result.hops).toHaveLength(3);
    expect(result.hops[0].status).toBe(301);
    expect(result.hops[1].status).toBe(302);
    expect(result.hops[2].status).toBe(200);
  });

  it("falls back to GET when HEAD returns 405", async () => {
    const methods: string[] = [];
    const mockFetch: typeof fetch = async (_input, init) => {
      const m = init?.method ?? "GET";
      methods.push(m);
      if (m === "HEAD") {
        return new Response(null, { status: 405 });
      }
      return new Response(null, { status: 200 });
    };

    const result = await resolveRedirectChain("https://example.com/page", {
      fetchFn: mockFetch,
      lookupFn: publicLookup,
    });

    expect(methods).toEqual(["HEAD", "GET"]);
    expect(result.hops[0].method).toBe("GET");
    expect(result.hops[0].status).toBe(200);
  });

  it("detects redirect loops", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://a.example.com/") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://b.example.com/" },
        });
      }
      return new Response(null, {
        status: 302,
        headers: { location: "https://a.example.com/" },
      });
    };

    await expect(
      resolveRedirectChain("https://a.example.com/", {
        fetchFn: mockFetch,
        lookupFn: publicLookup,
      })
    ).rejects.toMatchObject({ code: "REDIRECT_LOOP" });
  });

  it("enforces maxHops limit", async () => {
    let count = 0;
    const mockFetch: typeof fetch = async () => {
      count += 1;
      return new Response(null, {
        status: 302,
        headers: { location: `https://example.com/hop-${count}` },
      });
    };

    await expect(
      resolveRedirectChain("https://example.com/start", {
        maxHops: 3,
        fetchFn: mockFetch,
        lookupFn: publicLookup,
      })
    ).rejects.toMatchObject({ code: "MAX_HOPS_EXCEEDED" });
  });
});
