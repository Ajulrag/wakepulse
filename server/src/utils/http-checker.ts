import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { HttpMethod } from "../types/database.js";
import { buildSafeTargetUrl } from "./url-security.js";

export interface HttpCheckResult {
  status: "success" | "failed" | "timeout" | "error";
  statusCode: number | null;
  responseTime: number | null;
  error: string | null;
}

interface HttpCheckInput {
  baseUrl: string;
  endpoint: string;
  method: HttpMethod;
  timeoutSeconds: number;
}

const MAX_RESPONSE_BYTES = 64 * 1024;
const RESPONSE_DRAIN_TIMEOUT_MS = 1_000;
const TRANSIENT_RETRY_DELAY_MS = 150;
const MULTI_ADDRESS_CONNECT_TIMEOUT_MS = 3_500;
const MIN_RETRY_REMAINING_MS = 1_000;

const RETRYABLE_CONNECTION_ERRORS = new Set([
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EADDRNOTAVAIL",
  "ECONNRESET",
  "EPIPE",
  "ECONNABORTED",
  "ETIMEDOUT",
]);

const TRANSIENT_SOCKET_ERRORS = new Set([
  "ECONNRESET",
  "EPIPE",
  "ECONNABORTED",
  "CONNECTION_CLOSED",
]);

function extractNetworkErrorCode(result: HttpCheckResult): string | null {
  if (result.status !== "error" || !result.error?.startsWith("NETWORK_ERROR:")) {
    return null;
  }

  return result.error.slice("NETWORK_ERROR:".length);
}

function shouldFallbackToNextAddress(result: HttpCheckResult): boolean {
  if (result.status === "timeout") {
    return true;
  }

  const code = extractNetworkErrorCode(result);
  return code !== null && RETRYABLE_CONNECTION_ERRORS.has(code);
}

function isTransientSocketFailure(result: HttpCheckResult): boolean {
  const code = extractNetworkErrorCode(result);
  return code !== null && TRANSIENT_SOCKET_ERRORS.has(code);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function checkHttpEndpoint(
  input: HttpCheckInput,
): Promise<HttpCheckResult> {
  const startedAt = performance.now();
  const totalBudgetMs = Math.max(100, input.timeoutSeconds * 1000);
  const deadlineAt = startedAt + totalBudgetMs;

  let target: Awaited<ReturnType<typeof buildSafeTargetUrl>>;

  try {
    target = await buildSafeTargetUrl(
      input.baseUrl,
      input.endpoint,
    );
  } catch (error) {
    return {
      status: "error",
      statusCode: null,
      responseTime: Math.round(
        performance.now() - startedAt,
      ),
      error:
        error instanceof Error
          ? error.message
          : "URL validation failed",
    };
  }

  let lastResult: HttpCheckResult | null = null;

  for (let index = 0; index < target.addresses.length; index += 1) {
    const remainingMs = Math.round(deadlineAt - performance.now());
    if (remainingMs <= 0) {
      break;
    }

    const remainingAddresses = target.addresses.length - index;
    const connectTimeoutMs =
      remainingAddresses > 1
        ? Math.min(remainingMs, MULTI_ADDRESS_CONNECT_TIMEOUT_MS)
        : undefined;

    const result = await checkAddress(
      target.url,
      target.addresses[index]!,
      input,
      startedAt,
      remainingMs,
      connectTimeoutMs,
    );

    if (!shouldFallbackToNextAddress(result)) {
      return result;
    }

    lastResult = result;
  }

  if (
    lastResult &&
    isTransientSocketFailure(lastResult) &&
    target.addresses[0]
  ) {
    const remainingBeforeDelay = deadlineAt - performance.now();
    if (remainingBeforeDelay > MIN_RETRY_REMAINING_MS) {
      await delay(TRANSIENT_RETRY_DELAY_MS);
      const remainingAfterDelay = Math.round(deadlineAt - performance.now());
      if (remainingAfterDelay > 200) {
        return checkAddress(
          target.url,
          target.addresses[0],
          input,
          startedAt,
          remainingAfterDelay,
        );
      }
    }
  }

  return (
    lastResult ?? {
      status: "error",
      statusCode: null,
      responseTime: Math.round(performance.now() - startedAt),
      error: "NETWORK_ERROR:UNKNOWN",
    }
  );
}

function checkAddress(
  url: URL,
  address: { address: string; family: 4 | 6 },
  input: HttpCheckInput,
  startedAt: number,
  timeoutMs: number,
  connectTimeoutMs?: number,
): Promise<HttpCheckResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timeout: ReturnType<typeof setTimeout>;
    let connectTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: HttpCheckResult) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      if (connectTimer) {
        clearTimeout(connectTimer);
      }
      resolve(result);
    };

    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        method: input.method,
        // Always open a fresh socket per check so idle keep-alive sockets closed
        // by upstream servers/proxies cannot trigger ECONNRESET on later polls.
        agent: false,
        headers: {
          Connection: "close",
          "User-Agent": "WakePulse-Monitor/1.0",
        },
        lookup: (_hostname, options, callback) => {
          if (typeof options === "object" && options.all) {
            callback(null, [address]);
            return;
          }

          callback(null, address.address, address.family);
        },
      },
      (response) => {
        let responseBytes = 0;
        const drainTimeout = setTimeout(
          () => response.destroy(),
          RESPONSE_DRAIN_TIMEOUT_MS,
        );
        response.on("data", (chunk: Buffer) => {
          responseBytes += chunk.length;
          if (responseBytes > MAX_RESPONSE_BYTES) {
            response.destroy();
          }
        });
        response.on("end", () => clearTimeout(drainTimeout));
        response.on("close", () => clearTimeout(drainTimeout));
        response.on("error", () => clearTimeout(drainTimeout));
        response.resume();

        const statusCode = response.statusCode ?? null;
        finish({
          status:
            statusCode !== null && statusCode >= 200 && statusCode < 300
              ? "success"
              : "failed",
          statusCode,
          responseTime: Math.round(performance.now() - startedAt),
          error:
            statusCode !== null && statusCode >= 200 && statusCode < 300
              ? null
              : statusCode === null
                ? "Request failed"
                : `HTTP ${statusCode}`,
        });
      },
    );

    timeout = setTimeout(() => {
      request.destroy(new Error("Request timed out"));
    }, Math.max(50, timeoutMs));

    if (connectTimeoutMs !== undefined && connectTimeoutMs < timeoutMs) {
      request.on("socket", (socket) => {
        if (!socket.connecting) {
          return;
        }
        connectTimer = setTimeout(() => {
          const error = Object.assign(new Error("TCP connect timed out"), {
            code: "ETIMEDOUT",
          });
          request.destroy(error);
        }, Math.max(50, connectTimeoutMs));

        socket.once("connect", () => {
          if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = undefined;
          }
        });
      });
    }

    request.on("error", (error: NodeJS.ErrnoException) => {
      const code = error.code;
      const timedOut =
        error.message === "Request timed out" ||
        code === "ETIMEDOUT";

      finish({
        status: timedOut ? "timeout" : "error",
        statusCode: null,
        responseTime: Math.round(performance.now() - startedAt),
        error: timedOut
          ? "Request timed out"
          : code && /^[A-Z0-9_]{2,40}$/.test(code)
            ? `NETWORK_ERROR:${code}`
            : "NETWORK_ERROR:UNKNOWN",
      });
    });

    request.on("close", () => {
      finish({
        status: "error",
        statusCode: null,
        responseTime: Math.round(performance.now() - startedAt),
        error: "NETWORK_ERROR:CONNECTION_CLOSED",
      });
    });

    request.end();
  });
}
