import { isIP } from "node:net"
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

type MiddlewareContext = Parameters<Parameters<typeof defineMiddleware>[0]>[0]

/** Normalize a single IP address (strip quotes, ports and IPv4-mapped IPv6). */
function normalizeIp(value: string | null | undefined): string | null {
  if (!value) return null

  let ip = value.trim()
  if (!ip) return null

  ip = ip.replace(/^"(.*)"$/, "$1").trim()
  if (!ip) return null

  // [IPv6] or [IPv6]:port
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]")
    if (end !== -1) ip = ip.slice(1, end)
  } else if (ip.includes(".")) {
    // IPv4:port (only one colon)
    const colon = ip.indexOf(":")
    if (colon !== -1 && colon === ip.lastIndexOf(":")) ip = ip.slice(0, colon)
  }

  // ::ffff:127.0.0.1 -> 127.0.0.1
  if (ip.toLowerCase().startsWith("::ffff:") && ip.includes(".")) {
    ip = ip.slice(7)
  }

  // Ignore non-IP values such as "unknown" so they cannot create a shared key.
  return isIP(ip) ? ip : null
}

function forwardedHeaderIp(headers: Headers, name: string): string | null {
  const value = headers.get(name)
  if (!value) return null

  // X-Forwarded-For is a comma-separated chain; the left-most entry is the
  // original client.
  for (const entry of value.split(",")) {
    const ip = normalizeIp(entry)
    if (ip) return ip
  }

  return null
}

/** Parse the RFC 7239 `Forwarded: for=...` header. */
function forwardedHeaderParam(headers: Headers): string | null {
  const value = headers.get("forwarded")
  if (!value) return null

  for (const element of value.split(",")) {
    const match = /(?:^|;)\s*for\s*=\s*"?([^";]+)"?/i.exec(element)
    const ip = match ? normalizeIp(match[1]) : null
    if (ip) return ip
  }

  return null
}

function shouldDebugClientIp() {
  return (
    process.env.RATE_LIMIT_DEBUG === "1" ||
    (process.env.RATE_LIMIT_DEBUG !== "0" &&
      process.env.NODE_ENV !== "production")
  )
}

function logClientIpCandidates(headers: Headers, resolved: string) {
  if (!shouldDebugClientIp()) return

  const candidates: Record<string, string> = {}
  for (const [name, value] of headers.entries()) {
    if (/(^|-)ip$|forward|client/.test(name)) candidates[name] = value
  }

  console.log("[rate-limit] resolved client IP", { resolved, candidates })
}

/**
 * Extract client IP.
 *
 * Forwarded headers should only be trusted when set by a trusted proxy.
 */
function clientIp(c: MiddlewareContext) {
  const headers = c.req.raw.headers

  const headerCandidates = [
    "cf-connecting-ip",
    "true-client-ip",
    "x-forwarded-for",
    "x-real-ip",
    "x-client-ip",
    "x-original-forwarded-for",
    "x-vercel-forwarded-for",
    "fastly-client-ip",
  ]

  let ip: string | null = null
  for (const name of headerCandidates) {
    ip = forwardedHeaderIp(headers, name)
    if (ip) break
  }
  ip ??= forwardedHeaderParam(headers)

  // Direct connection fallback (Node.js). Under Bun/other runtimes `c.env`
  // may not contain a Node incoming socket, so try the runtime's own IP helper.
  if (!ip) {
    try {
      ip = normalizeIp(getConnInfo(c).remote.address)
    } catch {
      // Not served through @hono/node-server; try Bun-style server bindings.
    }
  }

  if (!ip) {
    const env = c.env as
      | {
          requestIP?: (request: Request) => { address?: string } | null
          incoming?: { socket?: { remoteAddress?: string } }
        }
      | undefined

    try {
      ip =
        normalizeIp(env?.requestIP?.(c.req.raw)?.address) ??
        normalizeIp(env?.incoming?.socket?.remoteAddress)
    } catch {
      // Fall through to the unknown fallback below.
    }
  }

  const resolved = ip ?? "unknown"
  logClientIpCandidates(headers, resolved)
  return resolved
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

      const message = tooManyAttemptsMessage(result.retryAfter)

      return c.json(
        {
          success: false,
          error: message,
          message,
          code: "RATE_LIMITED",
          retryAfter: result.retryAfter,
        },
        429
      )
    }
    await next()
  })
