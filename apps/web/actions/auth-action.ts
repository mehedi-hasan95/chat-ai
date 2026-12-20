"use server"

import { cookies, headers } from "next/headers"
import { authApi } from "@/lib/authApi"
import {
  registerSchema,
  resendOtpSchema,
  signInSchema,
  verifyEmailSchema,
  type RegisterInput,
  type ResendOtpInput,
  type SignInInput,
  type VerifyEmailInput,
} from "@workspace/schemas"
export type AuthIssue = { path: string; message: string }

type ValidationError = {
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey>
    message: string
  }>
}

export type ActionFailure = {
  ok: false
  message: string
  code?: string
  retryAfter?: number
  fieldErrors?: Record<string, string[]>
  issues?: AuthIssue[]
}

export type AuthUser = {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
  image: string | null
}

export type AuthSession = {
  id: string
  userId: string
  expiresAt: string | null
}

export type RegistrationResult =
  | {
      ok: true
      registrationId: string
      email: string
      expiresIn: number
      otpExpiresIn: number
    }
  | ActionFailure

export type VerifyEmailResult =
  { ok: true; message: string; user: AuthUser } | ActionFailure

export type ResendOtpResult =
  | { ok: true; registrationId: string; message: string; otpExpiresIn: number }
  | ActionFailure

export type SignInResult = { ok: true; user: AuthUser } | ActionFailure

export type SignOutResult = { ok: true } | ActionFailure

export type SessionResult =
  | { ok: true; authenticated: false }
  | { ok: true; authenticated: true; user: AuthUser; session: AuthSession }
  | ActionFailure

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function unexpectedResponse(): ActionFailure {
  return {
    ok: false,
    message: "Unexpected response from the auth service.",
  }
}

function readIssues(value: unknown): AuthIssue[] | undefined {
  if (!Array.isArray(value)) return undefined

  const issues = value.flatMap((issue) =>
    isRecord(issue) &&
    typeof issue.path === "string" &&
    typeof issue.message === "string"
      ? [{ path: issue.path, message: issue.message }]
      : []
  )

  return issues.length > 0 ? issues : undefined
}

/**
 * The auth service returns `{ error, code, retryAfter?, issues? }` on failure.
 * Normalize it into the discriminated result the UI consumes.
 */
function toFailure(responseHeaders: Headers, body: unknown): ActionFailure {
  const payload = isRecord(body) ? body : {}

  const headerRetryAfter = Number(responseHeaders.get("retry-after"))
  const retryAfter =
    typeof payload.retryAfter === "number"
      ? payload.retryAfter
      : Number.isFinite(headerRetryAfter) && headerRetryAfter > 0
        ? headerRetryAfter
        : undefined

  return {
    ok: false,
    message:
      typeof payload.error === "string"
        ? payload.error
        : "Something went wrong. Please try again.",
    code: typeof payload.code === "string" ? payload.code : undefined,
    retryAfter,
    issues: readIssues(payload.issues),
  }
}

function toValidationFailure(error: ValidationError): ActionFailure {
  const fieldErrors: Record<string, string[]> = {}

  for (const issue of error.issues) {
    const field = issue.path.map(String).join(".")
    if (!field) continue

    const messages = fieldErrors[field] ?? []
    messages.push(issue.message)
    fieldErrors[field] = messages
  }

  return { ok: false, message: "Invalid payload", fieldErrors }
}

function readUser(value: unknown): AuthUser | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.email !== "string"
  ) {
    return null
  }

  return {
    id: value.id,
    name: typeof value.name === "string" ? value.name : "",
    email: value.email,
    role: typeof value.role === "string" ? value.role : "user",
    emailVerified: value.emailVerified === true,
    image: typeof value.image === "string" ? value.image : null,
  }
}

function readSession(value: unknown): AuthSession | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.userId !== "string"
  ) {
    return null
  }

  return {
    id: value.id,
    userId: value.userId,
    expiresAt:
      typeof value.expiresAt === "string"
        ? value.expiresAt
        : value.expiresAt instanceof Date
          ? value.expiresAt.toISOString()
          : null,
  }
}

/**
 * Forward the caller's IP-related headers so the auth service's IP-based rate
 * limiter sees the real client instead of the Next.js server. Cookies are only
 * passed when the upstream endpoint needs the session.
 */
async function upstreamHeaders(options: { withCookies?: boolean } = {}) {
  const incoming = await headers()
  const result: Record<string, string> = {}

  for (const name of [
    "cf-connecting-ip",
    "true-client-ip",
    "x-forwarded-for",
    "x-real-ip",
    "x-client-ip",
    "x-original-forwarded-for",
    "x-vercel-forwarded-for",
    "fastly-client-ip",
    "forwarded",
    "user-agent",
  ]) {
    const value = incoming.get(name)
    if (value) result[name] = value
  }

  if (
    process.env.AUTH_IP_DEBUG === "1" ||
    (process.env.AUTH_IP_DEBUG !== "0" && process.env.NODE_ENV === "development")
  ) {
    const candidates: Record<string, string> = {}
    incoming.forEach((value, name) => {
      if (/(^|-)ip$|forward|client/.test(name)) candidates[name] = value
    })
    console.log("[auth-ip-debug] incoming headers", candidates)
  }

  if (options.withCookies) {
    const cookieHeader = incoming.get("cookie")
    if (cookieHeader) result.cookie = cookieHeader
  }

  return result
}

type CookieUpdate = {
  name: string
  value: string
  options: {
    path?: string
    maxAge?: number
    expires?: Date
    httpOnly?: boolean
    secure?: boolean
    sameSite?: "lax" | "strict" | "none"
    domain?: string
  }
}

function parseSetCookie(header: string): CookieUpdate | null {
  const [pair, ...attributes] = header.split(";")
  if (!pair) return null

  const separator = pair.indexOf("=")
  if (separator <= 0) return null

  const name = pair.slice(0, separator).trim()
  const value = pair.slice(separator + 1).trim()
  if (!name) return null

  const options: CookieUpdate["options"] = {}

  for (const attribute of attributes) {
    const separatorIndex = attribute.indexOf("=")
    const key = (
      separatorIndex === -1 ? attribute : attribute.slice(0, separatorIndex)
    )
      .trim()
      .toLowerCase()
    const attributeValue =
      separatorIndex === -1 ? "" : attribute.slice(separatorIndex + 1).trim()

    switch (key) {
      case "path":
        if (attributeValue) options.path = attributeValue
        break
      case "max-age": {
        const maxAge = Number(attributeValue)
        if (Number.isFinite(maxAge)) options.maxAge = maxAge
        break
      }
      case "expires": {
        const expires = new Date(attributeValue)
        if (!Number.isNaN(expires.getTime())) options.expires = expires
        break
      }
      case "httponly":
        options.httpOnly = true
        break
      case "secure":
        options.secure = true
        break
      case "domain":
        if (attributeValue) options.domain = attributeValue
        break
      case "samesite": {
        const sameSite = attributeValue.toLowerCase()
        if (
          sameSite === "lax" ||
          sameSite === "strict" ||
          sameSite === "none"
        ) {
          options.sameSite = sameSite
        }
        break
      }
    }
  }

  return { name, value, options }
}

/**
 * Re-emit the auth service's Set-Cookie headers on the Server Action response
 * so session cookies land on the user's browser for the web app's origin.
 */
async function forwardSetCookies(responseHeaders: Headers): Promise<void> {
  const updates = responseHeaders
    .getSetCookie()
    .map(parseSetCookie)
    .filter((update): update is CookieUpdate => update !== null)

  if (updates.length === 0) return

  const cookieStore = await cookies()

  for (const { name, value, options } of updates) {
    cookieStore.set(name, value, options)
  }
}

export const registrationAction = async (
  values: RegisterInput
): Promise<RegistrationResult> => {
  const parsed = registerSchema.safeParse(values)
  if (!parsed.success) return toValidationFailure(parsed.error)

  const { name, email, password, role } = parsed.data

  try {
    const response = await authApi.api.auth.register.$post(
      { json: { name, email, password, role } },
      { headers: await upstreamHeaders() }
    )

    const body: unknown = await response.json().catch(() => null)

    if (!response.ok) return toFailure(response.headers, body)
    if (!isRecord(body)) return unexpectedResponse()

    const {
      registrationId,
      email: registeredEmail,
      expiresIn,
      otpExpiresIn,
    } = body

    if (
      typeof registrationId !== "string" ||
      typeof registeredEmail !== "string"
    ) {
      return unexpectedResponse()
    }

    return {
      ok: true,
      registrationId,
      email: registeredEmail,
      expiresIn: typeof expiresIn === "number" ? expiresIn : 0,
      otpExpiresIn: typeof otpExpiresIn === "number" ? otpExpiresIn : 0,
    }
  } catch (error) {
    console.error("[web] registration failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}

export const verifyEmailAction = async (
  values: VerifyEmailInput
): Promise<VerifyEmailResult> => {
  const parsed = verifyEmailSchema.safeParse(values)
  if (!parsed.success) return toValidationFailure(parsed.error)

  const { registrationId, otp } = parsed.data

  try {
    const response = await authApi.api.auth["email-otp"]["verify-email"].$post(
      { json: { registrationId, otp } },
      { headers: await upstreamHeaders() }
    )

    const body: unknown = await response.json().catch(() => null)

    if (!response.ok) return toFailure(response.headers, body)
    if (!isRecord(body)) return unexpectedResponse()

    const user = readUser(body.user)
    if (!user) return unexpectedResponse()

    return {
      ok: true,
      message: typeof body.message === "string" ? body.message : "",
      user,
    }
  } catch (error) {
    console.error("[web] verify email failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}

export const resendOtpAction = async (
  values: ResendOtpInput
): Promise<ResendOtpResult> => {
  const parsed = resendOtpSchema.safeParse(values)
  if (!parsed.success) return toValidationFailure(parsed.error)

  const { registrationId } = parsed.data

  try {
    const response = await authApi.api.auth["resend-otp"].$post(
      { json: { registrationId } },
      { headers: await upstreamHeaders() }
    )

    const body: unknown = await response.json().catch(() => null)

    if (!response.ok) return toFailure(response.headers, body)
    if (!isRecord(body)) return unexpectedResponse()

    const { registrationId: nextRegistrationId, message, otpExpiresIn } = body

    if (typeof nextRegistrationId !== "string") return unexpectedResponse()

    return {
      ok: true,
      registrationId: nextRegistrationId,
      message: typeof message === "string" ? message : "",
      otpExpiresIn: typeof otpExpiresIn === "number" ? otpExpiresIn : 0,
    }
  } catch (error) {
    console.error("[web] resend OTP failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}

export const signInAction = async (
  values: SignInInput
): Promise<SignInResult> => {
  const parsed = signInSchema.safeParse(values)
  if (!parsed.success) return toValidationFailure(parsed.error)

  const { email, password, rememberMe } = parsed.data

  try {
    const response = await authApi.api.auth["sign-in"].$post(
      { json: { email, password, rememberMe } },
      { headers: await upstreamHeaders() }
    )

    const body: unknown = await response.json().catch(() => null)

    if (!response.ok) return toFailure(response.headers, body)

    await forwardSetCookies(response.headers)

    if (!isRecord(body)) return unexpectedResponse()

    const user = readUser(body.user)
    if (!user) return unexpectedResponse()

    return { ok: true, user }
  } catch (error) {
    console.error("[web] sign-in failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}

export const signOutAction = async (): Promise<SignOutResult> => {
  try {
    const response = await authApi.api.auth["sign-out"].$post(undefined, {
      headers: await upstreamHeaders({ withCookies: true }),
    })

    const body: unknown = await response.json().catch(() => null)

    if (!response.ok) return toFailure(response.headers, body)

    await forwardSetCookies(response.headers)

    return { ok: true }
  } catch (error) {
    console.error("[web] sign-out failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}

export const getSessionAction = async (): Promise<SessionResult> => {
  try {
    const response = await authApi.api.me.$get(undefined, {
      headers: await upstreamHeaders({ withCookies: true }),
    })

    const body: unknown = await response.json().catch(() => null)
    // Widen before branching: Hono types the 401 branch exclusively, which
    // would otherwise narrow `response` itself to `never` past this check.
    const status: number = response.status
    const responseHeaders: Headers = response.headers

    if (status === 401) {
      return { ok: true, authenticated: false }
    }

    if (status >= 400) {
      return toFailure(responseHeaders, body)
    }

    if (!isRecord(body)) return unexpectedResponse()

    const user = readUser(body.user)
    const session = readSession(body.session)
    if (!user || !session) return unexpectedResponse()

    return { ok: true, authenticated: true, user, session }
  } catch (error) {
    console.error("[web] session lookup failed", error)

    return {
      ok: false,
      message: "Something went wrong. Please try again.",
    }
  }
}
