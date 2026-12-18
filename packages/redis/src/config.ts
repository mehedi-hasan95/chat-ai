import type { RedisOptions } from "ioredis"

export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379"

export const redisOptions: RedisOptions = {
  // Fail fast instead of queueing commands forever when Redis is unreachable
  // (important on serverless, where a hung request hits the function timeout).
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  retryStrategy: (times) => Math.min(times * 200, 3000),
}
