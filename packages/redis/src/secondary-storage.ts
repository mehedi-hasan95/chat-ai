import { redis } from "./client.js"

// INCR the key, and start the expiry only on the first hit, atomically.
const INCREMENT_SCRIPT = `
local value = redis.call("INCR", KEYS[1])
if value == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return value
`

export function createSecondaryStorage(prefix = "auth:") {
  const k = (key: string) => `${prefix}${key}`

  return {
    get: async (key: string) => {
      return redis.get(k(key))
    },

    set: async (key: string, value: string, ttl?: number) => {
      if (ttl) {
        await redis.set(k(key), value, "EX", ttl)
      } else {
        await redis.set(k(key), value)
      }
    },

    delete: async (key: string) => {
      await redis.del(k(key))
    },

    // read and remove in one step (single-use tokens/OTPs), needs Redis 6.2+
    getAndDelete: async (key: string) => {
      return redis.getdel(k(key))
    },

    // atomic counter with expiry, used by the built-in rate limiter
    increment: async (key: string, ttl: number) => {
      if (!Number.isInteger(ttl) || ttl <= 0) {
        throw new TypeError("Redis increment TTL must be a positive integer")
      }
      const value = await redis.eval(INCREMENT_SCRIPT, 1, k(key), String(ttl))
      return Number(value)
    },
  }
}
