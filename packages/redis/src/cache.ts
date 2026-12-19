import { redis } from "./client.js"
import type { CacheSetOptions } from "./types.js"

export async function getJSON<T>(key: string): Promise<T | null> {
  const raw = await redis.get(key)
  if (raw === null) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export async function setJSON<T>(
  key: string,
  value: T,
  options: CacheSetOptions = {}
) {
  const payload = JSON.stringify(value)
  if (options.ttl) {
    await redis.set(key, payload, "EX", options.ttl)
  } else {
    await redis.set(key, payload)
  }
}

export async function del(...keys: string[]) {
  if (keys.length === 0) return 0
  return redis.del(...keys)
}

/** Delete all keys matching a pattern, using SCAN (safe for production, unlike KEYS). */
export async function delByPattern(pattern: string) {
  let deleted = 0
  const stream = redis.scanStream({ match: pattern, count: 100 })

  for await (const keys of stream as AsyncIterable<string[]>) {
    if (keys.length) deleted += await redis.unlink(...keys)
  }
  return deleted
}

/** Cache-aside helper: return cached value or compute, store, and return it. */
export async function remember<T>(
  key: string,
  ttl: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const cached = await getJSON<T>(key)
  if (cached !== null) return cached

  const fresh = await fetcher()
  await setJSON(key, fresh, { ttl })
  return fresh
}
