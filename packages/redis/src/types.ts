export type MessageHandler<T = unknown> = (
  message: T,
  channel: string
) => void | Promise<void>

export interface CacheSetOptions {
  /** TTL in seconds */
  ttl?: number
}
