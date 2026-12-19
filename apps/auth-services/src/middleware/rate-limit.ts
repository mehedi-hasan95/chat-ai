import { rateLimitWithBlock } from "@workspace/redis"
import { defineMiddleware } from "hono/handler"
import { getConnInfo } from "@hono/node-server/conninfo"

interface RateLimitOptions {
  /** Bucket name, e.g. `signin`. */
  name: string
  max: number
  /** Window length in seconds. */
  window: number
  /** Block duration once the limit is exceeded, in seconds. */
  blockFor: number
}

/**
 * Extract client IP.
 *
 * Forwarded headers should only be trusted when set by a trusted proxy.
 */
function clientIp(c: Parameters<Parameters<typeof defineMiddleware>[0]>[0]) {
  const headers = c.req.raw.headers

  const cfIp = headers.get("cf-connecting-ip")
  const realIp = headers.get("x-real-ip")
  const forwardedIp = headers.get("x-forwarded-for")?.split(",")[0]?.trim()

  // Cloudflare
  if (cfIp?.trim()) return cfIp.trim()

  // Reverse proxy
  if (realIp?.trim()) return realIp.trim()

  if (forwardedIp) return forwardedIp

  // Direct connection fallback (Node.js). Under Bun/other runtimes `c.env`
  // may not contain a Node incoming socket, so fail closed to "unknown".
  try {
    return getConnInfo(c).remote.address ?? "unknown"
  } catch {
    return "unknown"
  }
}

/** Human-readable wait time for a 429 response, rounded up to whole minutes. */
export function tooManyAttemptsMessage(retryAfterSeconds: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60))

  return `Too many attempts. Try again in ${minutes} ${
    minutes === 1 ? "minute" : "minutes"
  }.`
}

/**
 * IP-based limiter backed by Redis.
 *
 * Direct `auth.api.*` calls bypass Better Auth's router-level rate limiter,
 * so custom auth routes must apply one themselves.
 */
export const rateLimit = (options: RateLimitOptions) =>
  defineMiddleware(async (c, next) => {
    const ip = clientIp(c)

    const result = await rateLimitWithBlock({
      key: `${options.name}:${ip}`,
      max: options.max,
      window: options.window,
      blockFor: options.blockFor,
    })

    if (result.allowed === false) {
      c.header("Retry-After", String(result.retryAfter))

      return c.json({ error: tooManyAttemptsMessage(result.retryAfter) }, 429)
    }
    await next()
  })
