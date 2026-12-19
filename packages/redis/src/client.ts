import { Redis } from "ioredis"
import { REDIS_URL, redisOptions } from "./config.js"

const globalForRedis = globalThis as unknown as { __redis?: Redis }

function createClient() {
  const client = new Redis(REDIS_URL, redisOptions)

  client.on("error", (err) => console.error("[redis] error:", err.message))
  client.on("connect", () => console.log("[redis] connected"))

  return client
}

/** Shared connection for normal commands (get/set/publish...). */
export const redis = globalForRedis.__redis ?? createClient()

// Reuse the instance across hot reloads in dev (Next.js / tsx watch)
if (process.env.NODE_ENV !== "production") globalForRedis.__redis = redis

/**
 * Create a NEW connection with the same config.
 * Needed for subscribers: a connection in subscribe mode can't run other commands.
 */
export const createRedisConnection = () => redis.duplicate()
