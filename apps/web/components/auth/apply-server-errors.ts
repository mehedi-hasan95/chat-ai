import type { FieldValues, Path, UseFormSetError } from "react-hook-form"
import type { ActionFailure } from "@/actions/auth-action"

/**
 * Map server-side validation issues from an auth action onto react-hook-form
 * fields. Returns true when at least one field error was applied.
 */
export function applyServerErrors<T extends FieldValues>(
  failure: ActionFailure,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[]
): boolean {
  let applied = false

  for (const [field, messages] of Object.entries(failure.fieldErrors ?? {})) {
    const message = messages[0]
    if (!message || !fields.includes(field as Path<T>)) continue

    setError(field as Path<T>, { type: "server", message })
    applied = true
  }

  if (applied) return true

  for (const issue of failure.issues ?? []) {
    if (!fields.includes(issue.path as Path<T>)) continue

    setError(issue.path as Path<T>, { type: "server", message: issue.message })
    applied = true
  }

  return applied
}
