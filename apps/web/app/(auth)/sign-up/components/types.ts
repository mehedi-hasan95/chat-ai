export type RegistrationInfo = {
  registrationId: string
  email: string
  expiresIn: number
  otpExpiresIn: number
}

export type VerifiedInfo = {
  message: string
  email: string
}

type ErrorBody = {
  error?: unknown
  message?: unknown
  issues?: Array<{ path?: unknown; message?: unknown }>
}

export type ErrorIssue = {
  path: string
  message: string
}

/**
 * Extract a user-facing message from an action result, whether it failed
 * during validation (`{ error }`) or because the API responded with an error
 * body (`{ ok: false, data: { message | error | issues } }`).
 */
export function getActionErrorMessage(
  result: unknown,
  fallback: string
): string {
  if (result && typeof result === "object") {
    const value = result as { error?: unknown; data?: unknown }

    if (typeof value.error === "string" && value.error) {
      return value.error
    }

    const data = value.data as ErrorBody | undefined

    if (data && typeof data === "object") {
      if (typeof data.message === "string" && data.message) {
        return data.message
      }

      if (typeof data.error === "string" && data.error) {
        return data.error
      }

      const issue = Array.isArray(data.issues) ? data.issues[0] : undefined

      if (issue && typeof issue.message === "string") {
        return issue.message
      }
    }
  }

  return fallback
}

/**
 * Extract field-level validation issues from an action result, if any.
 */
export function getErrorIssues(result: unknown): ErrorIssue[] {
  if (!result || typeof result !== "object") return []

  const data = (result as { data?: ErrorBody }).data

  if (!data || !Array.isArray(data.issues)) return []

  return data.issues.flatMap((issue) =>
    typeof issue.path === "string" && typeof issue.message === "string"
      ? [{ path: issue.path, message: issue.message }]
      : []
  )
}
