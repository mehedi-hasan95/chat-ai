import type { Redis } from "ioredis"
import { createRedisConnection, redis } from "./client.js"
import type { MessageHandler } from "./types.js"

export async function publish<T>(channel: string, message: T) {
  return redis.publish(channel, JSON.stringify(message))
}

let subscriber: Redis | null = null
const handlers = new Map<string, Set<MessageHandler<any>>>()

function getSubscriber() {
  if (subscriber) return subscriber

  subscriber = createRedisConnection()

  subscriber.on("message", async (channel, raw) => {
    const set = handlers.get(channel)
    if (!set) return

    let parsed: unknown = raw
    try {
      parsed = JSON.parse(raw)
    } catch {
      /* keep raw string */
    }

    for (const handler of set) {
      try {
        await handler(parsed, channel)
      } catch (err) {
        console.error(`[redis] handler error on "${channel}":`, err)
      }
    }
  })

  return subscriber
}

/** Subscribe to a channel. Returns an unsubscribe function. */
export async function subscribe<T = unknown>(
  channel: string,
  handler: MessageHandler<T>
) {
  const sub = getSubscriber()

  let set = handlers.get(channel)
  if (!set) {
    set = new Set()
    handlers.set(channel, set)
    await sub.subscribe(channel)
  }
  set.add(handler)

  return async () => {
    set!.delete(handler)
    if (set!.size === 0) {
      handlers.delete(channel)
      await sub.unsubscribe(channel)
    }
  }
}

export async function closeSubscriber() {
  if (subscriber) {
    await subscriber.quit()
    subscriber = null
    handlers.clear()
  }
}
