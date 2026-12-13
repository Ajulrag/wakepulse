import { describe, expect, it } from "vitest";
import {
  normalizeClientIp,
  parseUserAgent,
  sanitizeReferrer,
  sanitizeShortMeta,
} from "../user-agent.js";
import type { Request } from "express";

describe("user-agent utilities", () => {
  it("parses common desktop, mobile, tablet, and bot user agents", () => {
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      ),
    ).toEqual({ deviceType: "desktop", browser: "Chrome", os: "Windows" });

    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ deviceType: "mobile", browser: "Safari", os: "iOS" });

    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/604.1",
      ),
    ).toEqual({ deviceType: "tablet", browser: "Chrome", os: "iOS" });

    expect(parseUserAgent("curl/8.6.0")).toEqual({
      deviceType: "bot",
      browser: "cURL",
      os: "Other",
    });

    expect(parseUserAgent("")).toEqual({
      deviceType: "unknown",
      browser: "Unknown",
      os: "Unknown",
    });
  });

  it("normalizes IPv4-mapped IPv6 addresses", () => {
    const req = { ip: "::ffff:203.0.113.42" } as Request;
    expect(normalizeClientIp(req)).toBe("203.0.113.42");

    const emptyReq = { ip: "" } as Request;
    expect(normalizeClientIp(emptyReq)).toBeNull();
  });

  it("extracts referrer hostname without query string or non-http schemes", () => {
    expect(sanitizeReferrer("https://news.ycombinator.com/item?id=123&p=2")).toBe(
      "news.ycombinator.com",
    );
    expect(sanitizeReferrer("javascript:alert(1)")).toBeNull();
    expect(sanitizeReferrer("not a url")).toBeNull();
  });

  it("sanitizes short client metadata strings", () => {
    expect(sanitizeShortMeta("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(sanitizeShortMeta("1920x1080", 32)).toBe("1920x1080");
    expect(sanitizeShortMeta("<script>alert(1)</script>")).toBeNull();
    expect(sanitizeShortMeta(123)).toBeNull();
  });
});
