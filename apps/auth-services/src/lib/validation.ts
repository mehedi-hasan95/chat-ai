import { zValidator } from "@hono/zod-validator"
import type { z } from "zod"

interface ValidationIssue {
  path: Array<string | number>
  message: string
}

interface ValidationFailure {
  success: false
  error: { issues: ValidationIssue[] }
}

/**
 * JSON body validator with a small, non-leaky error response.
 * The schema still drives the RPC client's input type.
 */
export function jsonBody<T extends z.ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (result.success) {
      return
    }

    // `@hono/zod-validator` types the hook result as `(success | failure) &
    // { target }`, which some TypeScript configurations fail to narrow on
    // `!result.success`. The cast is safe: `error` is present on every
    // failure result and we only reach it after checking `success`.
    const { issues } = (result as unknown as ValidationFailure).error

    return c.json(
      {
        error: "Invalid request body",
        issues: issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400
    )
  })
}
