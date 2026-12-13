import type { Request } from "express";

export type DeviceType = "desktop" | "mobile" | "tablet" | "bot" | "unknown";

export interface ParsedClientMeta {
  deviceType: DeviceType;
  browser: string;
  os: string;
  ipAddress: string | null;
}

export function normalizeClientIp(req: Request): string | null {
  const raw = req.ip || req.socket?.remoteAddress || null;
  if (!raw) {
    return null;
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("::ffff:")) {
    return trimmed.slice(7);
  }

  return trimmed.slice(0, 64);
}

export function parseUserAgent(userAgentHeader: string | undefined): {
  deviceType: DeviceType;
  browser: string;
  os: string;
} {
  const ua = (userAgentHeader ?? "").trim();
  if (!ua) {
    return { deviceType: "unknown", browser: "Unknown", os: "Unknown" };
  }

  let deviceType: DeviceType = "desktop";
  if (/bot|crawl|spider|slurp|curl|wget|python-requests/i.test(ua)) {
    deviceType = "bot";
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = "tablet";
  } else if (/mobile|iphone|ipod|blackberry|iemobile|opera mini/i.test(ua)) {
    deviceType = "mobile";
  }

  let os = "Other";
  if (/windows nt/i.test(ua)) {
    os = "Windows";
  } else if (/iphone|ipad|ipod/i.test(ua)) {
    os = "iOS";
  } else if (/android/i.test(ua)) {
    os = "Android";
  } else if (/mac os x|macintosh/i.test(ua)) {
    os = "macOS";
  } else if (/cros/i.test(ua)) {
    os = "ChromeOS";
  } else if (/linux/i.test(ua)) {
    os = "Linux";
  }

  let browser = "Other";
  if (/edg\//i.test(ua)) {
    browser = "Edge";
  } else if (/opr\/|opera/i.test(ua)) {
    browser = "Opera";
  } else if (/chrome\/|crios\//i.test(ua) && !/edg\//i.test(ua)) {
    browser = "Chrome";
  } else if (/firefox\/|fxios\//i.test(ua)) {
    browser = "Firefox";
  } else if (/safari\//i.test(ua) && !/chrome\/|crios\//i.test(ua)) {
    browser = "Safari";
  } else if (/curl/i.test(ua)) {
    browser = "cURL";
  }

  return { deviceType, browser, os };
}

export function extractClientMeta(req: Request): ParsedClientMeta {
  const rawUa =
    typeof req.headers["user-agent"] === "string"
      ? req.headers["user-agent"]
      : undefined;
  const parsed = parseUserAgent(rawUa);

  return {
    ...parsed,
    ipAddress: normalizeClientIp(req),
  };
}

export function sanitizeReferrer(rawReferrer: unknown): string | null {
  if (typeof rawReferrer !== "string") {
    return null;
  }

  const trimmed = rawReferrer.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.hostname.slice(0, 120);
  } catch {
    return null;
  }
}

export function sanitizeShortMeta(
  value: unknown,
  maxLength = 64,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value.trim().replace(/[\r\n\t]+/g, " ");
  if (!cleaned || cleaned.length > maxLength) {
    return null;
  }

  if (!/^[A-Za-z0-9_/+.: -]+$/.test(cleaned)) {
    return null;
  }

  return cleaned;
}
