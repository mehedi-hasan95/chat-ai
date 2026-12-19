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

export async function rateLimitWithBlock({
  key,
  max,
  window,
  blockFor,
}: RateLimitOptions): Promise<RateLimitResult> {
  const blockKey = `rl:block:${key}`
  const countKey = `rl:count:${key}`

  // 1. already blocked?
  const blockTtl = await redis.ttl(blockKey)
  if (blockTtl > 0) return { allowed: false, retryAfter: blockTtl }

  // 2. count this request
  const results = await redis.multi().incr(countKey).ttl(countKey).exec()
  const count = Number(results?.[0]?.[1] ?? 0)
  const ttl = Number(results?.[1]?.[1] ?? -1)

  // first request in the window: start the timer
  if (ttl === -1) await redis.expire(countKey, window)

  // 3. over the limit: block for a longer time
  if (count > max) {
    await redis.set(blockKey, "1", "EX", blockFor)
    await redis.del(countKey)
    return { allowed: false, retryAfter: blockFor }
  }

  return { allowed: true, remaining: max - count }
}
