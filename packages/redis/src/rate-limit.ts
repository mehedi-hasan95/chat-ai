import { redis } from "./client.js"

interface RateLimitOptions {
  /** unique identifier, e.g. `signin:${ip}` */
  key: string
  /** max requests allowed inside the window */
  max: number
  /** window length in seconds */
  window: number
  /** how long to block after exceeding the limit, in seconds */
  blockFor: number
}

export type RateLimitResult =
  { allowed: true; remaining: number } | { allowed: false; retryAfter: number }

// Check the block, increment the per-key counter, start its expiry, and set the
// block as one atomic operation. Keeping this in Redis avoids races between
// concurrent requests and guarantees a counter can never be left without a TTL.
const RATE_LIMIT_SCRIPT = `
local blockKey = KEYS[1]
local countKey = KEYS[2]
local max = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local blockFor = tonumber(ARGV[3])

local blockTtl = redis.call("TTL", blockKey)
if blockTtl >= 0 then
  return {0, math.max(blockTtl, 1)}
elseif blockTtl == -1 then
  redis.call("EXPIRE", blockKey, blockFor)
  return {0, blockFor}
end

local count = redis.call("INCR", countKey)
if redis.call("TTL", countKey) < 0 then
  redis.call("EXPIRE", countKey, window)
end

if count > max then
  redis.call("SET", blockKey, "1", "EX", blockFor)
  redis.call("DEL", countKey)
  return {0, blockFor}
end

return {1, max - count}
`

export async function rateLimitWithBlock({
  key,
  max,
  window,
  blockFor,
}: RateLimitOptions): Promise<RateLimitResult> {
  const blockKey = `rl:block:${key}`
  const countKey = `rl:count:${key}`

  const result = await redis.eval(
    RATE_LIMIT_SCRIPT,
    2,
    blockKey,
    countKey,
    String(max),
    String(window),
    String(blockFor)
  )

  if (!Array.isArray(result) || result.length < 2) {
    throw new Error("Unexpected rate limit script result")
  }

  const allowed = Number(result[0]) === 1
  const value = Number(result[1])

  return allowed
    ? { allowed: true, remaining: value }
    : { allowed: false, retryAfter: value }
}
