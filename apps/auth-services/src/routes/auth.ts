import type { Context } from "hono"
import { Hono } from "hono"
import { APIError } from "better-auth/api"
import { auth, hashPassword, sendVerificationOtp } from "@workspace/auth"
import {
  registerSchema,
  resendOtpSchema,
  signInSchema,
  verifyEmailSchema,
} from "@workspace/schemas"
import { corsOrigins } from "../config.js"
import { jsonBody } from "../lib/validation.js"
import { rateLimit, tooManyAttemptsMessage } from "../middleware/rate-limit.js"
import {
  OTP_TTL_SECONDS,
  resendRegistrationOtp,
  registerPendingRegistration,
  verifyPendingRegistrationOtp,
} from "../lib/registration.js"
import { registrationStore } from "../lib/registration-store.js"
import { provisionAccount } from "../lib/account-provisioning.js"

type AuthUser = typeof auth.$Infer.Session.user

function errorResponse(
  c: Context,
  status: 400 | 401 | 403 | 409 | 429 | 500,
  code: string,
  message: string,
  extra?: Record<string, unknown>
) {
  return c.json(
    {
      success: false,
      error: message,
      message,
      code,
      ...extra,
    },
    status
  )
}

function tooManyRequests(c: Context, error: APIError | { retryAfter: number }) {
  if (error instanceof APIError) {
    const headers = new Headers(error.headers)
    const retryAfter = Number(
      headers.get("x-retry-after") ?? headers.get("retry-after")
    )

    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      c.header("Retry-After", String(retryAfter))
      return errorResponse(
        c,
        429,
        "RATE_LIMITED",
        tooManyAttemptsMessage(retryAfter),
        { retryAfter }
      )
    }

    return errorResponse(
      c,
      429,
      "RATE_LIMITED",
      "Too many attempts. Try again later."
    )
  }

  c.header("Retry-After", String(error.retryAfter))
  return errorResponse(
    c,
    429,
    "RATE_LIMITED",
    tooManyAttemptsMessage(error.retryAfter),
    { retryAfter: error.retryAfter }
  )
}

/** Copy Better Auth's session cookies onto the Hono response. */
function forwardCookies(c: Context, headers: Headers) {
  for (const cookie of headers.getSetCookie()) {
    c.header("Set-Cookie", cookie, { append: true })
  }
}

const authRoutes = new Hono()
  // Custom routes bypass Better Auth's router middleware, so validate the
  // Origin here as well (CSRF defense in depth; CORS alone is not enough).
  .use(async (c, next) => {
    const origin = c.req.header("origin")

    if (origin && !corsOrigins.includes(origin)) {
      return c.json({ error: "Invalid origin" }, 403)
    }

    await next()
  })
  .use(async (c, next) => {
    await next()
    c.header("Cache-Control", "no-store")
  })
  .get("/", (c) => {
    return c.text("Welcome Mehedi")
  })
  .post(
    "/register",
    rateLimit({
      name: "signup",
      max: 3, // 3 registrations
      window: 60, // per minute
      blockFor: 3600, // then blocked for an hour
    }),
    jsonBody(registerSchema),
    async (c) => {
      const input = c.req.valid("json")

      try {
        // Registration data lives only in Redis for 10 minutes. Nothing is
        // written to PostgreSQL until the OTP is verified.
        const result = await registerPendingRegistration(input, {
          store: registrationStore,
          hashPassword,
          sendVerificationOtp,
        })

        return c.json(
          {
            success: true,
            registrationId: result.registrationId,
            email: result.email,
            requiresEmailVerification: true,
            message:
              "Registration successful. Please verify the OTP sent to your email.",
            expiresIn: result.expiresIn,
            otpExpiresIn: result.otpExpiresIn,
          },
          201
        )
      } catch (error) {
        console.error(
          "[api] register failed",
          error instanceof Error ? error.message : "unknown error"
        )

        return errorResponse(c, 500, "INTERNAL_ERROR", "Internal Server Error")
      }
    }
  )
  .post(
    "/email-otp/verify-email",
    rateLimit({
      name: "verify-registration",
      max: 5,
      window: 60,
      blockFor: 300,
    }),
    jsonBody(verifyEmailSchema),
    async (c) => {
      const { registrationId, otp } = c.req.valid("json")

      try {
        const result = await verifyPendingRegistrationOtp(
          { registrationId, otp },
          {
            store: registrationStore,
            hashPassword,
            sendVerificationOtp,
            provisionAccount,
          }
        )

        switch (result.status) {
          case "verified":
            return c.json(
              {
                success: true,
                status: true,
                message:
                  "Your account has been created and verified successfully.",
                token: null,
                user: result.user,
              },
              200
            )

          case "registration_expired":
            return errorResponse(
              c,
              400,
              "REGISTRATION_EXPIRED",
              "Your registration session has expired. Please register again."
            )

          case "otp_expired":
            return errorResponse(
              c,
              400,
              "OTP_EXPIRED",
              "Your OTP has expired. Please request a new OTP."
            )

          case "invalid_otp": {
            const minutes = Math.max(
              1,
              Math.ceil(result.retryAfterSeconds / 60)
            )

            return errorResponse(
              c,
              400,
              "INVALID_OTP",
              `Invalid OTP. Please try again ${result.attemptsRemaining === 0 ? `after ${minutes} {minutes === 1 ? "minute" : "minutes"}` : ""}.`,
              { attemptsRemaining: result.attemptsRemaining }
            )
          }

          case "max_attempts":
            return errorResponse(
              c,
              400,
              "OTP_INVALIDATED",
              "Maximum verification attempts reached. Your OTP has been invalidated. Please request a new OTP."
            )

          case "otp_used":
            return errorResponse(
              c,
              400,
              "OTP_USED",
              "This OTP has already been used. Please request a new OTP."
            )

          case "verification_in_progress":
            return errorResponse(
              c,
              409,
              "VERIFICATION_IN_PROGRESS",
              "Verification is already in progress. Please try again."
            )

          case "duplicate_account":
            return errorResponse(
              c,
              400,
              "ACCOUNT_EXISTS",
              "An account with this email already exists. Please sign in instead."
            )
        }
      } catch (error) {
        console.error(
          "[api] verify email failed",
          error instanceof Error ? error.message : "unknown error"
        )

        return errorResponse(c, 500, "INTERNAL_ERROR", "Internal Server Error")
      }
    }
  )
  .post(
    "/resend-otp",
    rateLimit({
      name: "resend-otp",
      max: 10,
      window: 60,
      blockFor: 300,
    }),
    jsonBody(resendOtpSchema),
    async (c) => {
      const { registrationId } = c.req.valid("json")
      return resendOtpResponse(c, registrationId)
    }
  )
  .post(
    "/email-otp/resend-otp",
    rateLimit({
      name: "resend-otp",
      max: 10,
      window: 60,
      blockFor: 300,
    }),
    jsonBody(resendOtpSchema),
    async (c) => {
      const { registrationId } = c.req.valid("json")
      return resendOtpResponse(c, registrationId)
    }
  )
  .post(
    "/sign-in",
    rateLimit({
      name: "signin",
      max: 3, // 3 attempts
      window: 10, // per 10 seconds
      blockFor: 300, // then blocked for 5 minutes
    }),
    jsonBody(signInSchema),
    async (c) => {
      const { email, password, rememberMe } = c.req.valid("json")

      try {
        const { headers, response } = await auth.api.signInEmail({
          body: { email, password, rememberMe },
          headers: c.req.raw.headers,
          returnHeaders: true,
        })

        forwardCookies(c, headers)

        const user: AuthUser = response.user

        return c.json(
          {
            success: true,
            message: "Signed in successfully",
            error: null,
            code: null,
            user,
          },
          200
        )
      } catch (error) {
        if (error instanceof APIError) {
          if (error.statusCode === 429) {
            return tooManyRequests(c, error)
          }

          // Email verification is only reported after the password checks out,
          // so it does not leak whether the address exists.
          if (error.body?.code === "EMAIL_NOT_VERIFIED") {
            return errorResponse(
              c,
              403,
              "EMAIL_NOT_VERIFIED",
              "Email not verified"
            )
          }

          // Never distinguish "unknown email" from "wrong password".
          return errorResponse(
            c,
            401,
            "INVALID_CREDENTIALS",
            "Invalid email or password"
          )
        }

        console.error(
          "[api] sign-in failed",
          error instanceof Error ? error.message : "unknown error"
        )

        return errorResponse(c, 500, "INTERNAL_ERROR", "Internal Server Error")
      }
    }
  )
  // Custom sign-out mirrors /sign-in: Better Auth's HTTP handler enforces an
  // Origin check whenever a Cookie header is present, which server-to-server
  // callers (e.g. Next.js Server Actions) do not send. Calling the API directly
  // avoids that check while still returning the clearing Set-Cookie headers.
  .post("/sign-out", async (c) => {
    try {
      const { headers } = await auth.api.signOut({
        headers: c.req.raw.headers,
        returnHeaders: true,
      })

      forwardCookies(c, headers)

      return c.json({ success: true }, 200)
    } catch (error) {
      console.error(
        "[api] sign-out failed",
        error instanceof Error ? error.message : "unknown error"
      )

      return c.json({ error: "Internal Server Error" }, 500)
    }
  })
  // Keep the native Better Auth endpoints (OAuth callbacks, OTP, session,
  // sign-out, password reset, …) available under /api/auth/*.
  .on(["GET", "POST"], "/*", (c) => auth.handler(c.req.raw))

async function resendOtpResponse(c: Context, registrationId: string) {
  try {
    const result = await resendRegistrationOtp(
      { registrationId },
      {
        store: registrationStore,
        hashPassword,
        sendVerificationOtp,
      }
    )

    switch (result.status) {
      case "sent":
        return c.json(
          {
            success: true,
            registrationId: result.registrationId,
            message: "A new verification code has been sent to your email.",
            otpExpiresIn: OTP_TTL_SECONDS,
          },
          200
        )

      case "registration_expired":
        return errorResponse(
          c,
          400,
          "REGISTRATION_EXPIRED",
          "Your registration session has expired. Please register again."
        )

      case "rate_limited":
        return tooManyRequests(c, { retryAfter: result.retryAfter })

      case "verification_in_progress":
        return errorResponse(
          c,
          409,
          "VERIFICATION_IN_PROGRESS",
          "Verification is already in progress. Please try again."
        )
    }
  } catch (error) {
    console.error(
      "[api] resend OTP failed",
      error instanceof Error ? error.message : "unknown error"
    )

    return errorResponse(c, 500, "INTERNAL_ERROR", "Internal Server Error")
  }
}

export default authRoutes
