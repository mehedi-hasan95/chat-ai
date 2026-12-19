import { hc } from "hono/client"
import type { AppType } from "./index.js"

/**
 * Typed Hono RPC client. Pre-computing the type here keeps editor/tsc
 * instantiation costs out of consumers (recommended for larger apps).
 *
 * Usage from another workspace package:
 *
 *   import { hcWithType } from "api/client"
 *   const client = hcWithType("https://api.example.com", {
 *     init: { credentials: "include" },
 *   })
 */
export type ApiClient = ReturnType<typeof hc<AppType>>

export const hcWithType = (...args: Parameters<typeof hc>): ApiClient =>
  hc<AppType>(...args)

export type { AppType }
