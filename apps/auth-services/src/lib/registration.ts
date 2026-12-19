import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { registerSchema, type RegisterInput } from "@workspace/schemas"
import { z } from "zod"

/** How long an unverified registration stays in Redis. */
export const REGISTRATION_TTL_SECONDS = 10 * 60

/** How long a verification OTP stays valid in Redis. */
export const OTP_TTL_SECONDS = 5 * 60

/** Maximum wrong OTP guesses before the current OTP is invalidated. */
export const MAX_REGISTRATION_OTP_ATTEMPTS = 3

/** Per-registration resend rate limit. */
export const RESEND_OTP_MAX_ATTEMPTS = 3
export const RESEND_OTP_WINDOW_SECONDS = 60
export const RESEND_OTP_BLOCK_SECONDS = 5 * 60

export const REGISTRATION_LOCK_TTL_MS = 15_000
export const REGISTRATION_LOCK_WAIT_MS = 5_000
const LOCK_RETRY_INTERVAL_MS = 20

/**
 * Shape of a registration waiting for email verification, stored in Redis
 * (never in PostgreSQL). Only the password hash is persisted.
 */
export const pendingRegistrationSchema = z.object({
  userId: z.string().min(1),
  registrationId: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254).trim().toLowerCase(),
  passwordHash: z.string().min(1),
  role: z.enum(["user", "admin"]).default("user"),
})

export type PendingRegistration = z.infer<typeof pendingRegistrationSchema>

export const otpStatusSchema = z.enum([
  "active",
  "invalidated",
  "verifying",
  "used",
])

export type OtpStatus = z.infer<typeof otpStatusSchema>

export const otpStateSchema = z.object({
  otpHash: z.string(),
  attempts: z.number().int().nonnegative(),
  status: otpStatusSchema,
})

export type OtpState = z.infer<typeof otpStateSchema>

export interface ProvisionedUser {
  id: string
  name: string
  email: string
  emailVerified: true
  image: null
  role: "user" | "admin"
  createdAt: Date
  updatedAt: Date
}

export class DuplicateAccountError extends Error {
  constructor() {
    super("An account with this email already exists")
    this.name = "DuplicateAccountError"
  }
}

export interface RegistrationStore {
  savePendingRegistration(
    registration: PendingRegistration,
    otpHash: string
  ): Promise<void>
  getPendingRegistration(
    registrationId: string
  ): Promise<PendingRegistration | null>
  deletePendingRegistration(registrationId: string): Promise<void>
  getOtpState(registrationId: string): Promise<OtpState | null>
  replaceOtp(registrationId: string, otpHash: string): Promise<void>
  updateOtpState(registrationId: string, state: OtpState): Promise<boolean>
  getOtpTtlSeconds(registrationId: string): Promise<number>
  tryAcquireLock(
    registrationId: string,
    token: string,
    ttlMs: number
  ): Promise<boolean>
  releaseLock(registrationId: string, token: string): Promise<void>
  consumeResendQuota(
    registrationId: string
  ): Promise<
    | { allowed: true; remaining: number }
    | { allowed: false; retryAfter: number }
  >
}

export interface RegistrationServiceDeps {
  store: RegistrationStore
  hashPassword: (password: string) => Promise<string>
  sendVerificationOtp: (payload: {
    email: string
    otp: string
    type: "email-verification"
  }) => Promise<void>
  generateOtp?: () => string
  generateId?: () => string
  lockWaitMs?: number
}

export function generateOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0")
}

function otpSecret() {
  const secret = process.env.BETTER_AUTH_SECRET

  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is required to hash registration OTPs")
  }

  return secret
}

export function hashOtp(registrationId: string, otp: string) {
  return createHmac("sha256", otpSecret())
    .update(`registration-otp:v1:${registrationId}:${otp}`)
    .digest("hex")
}

export function verifyOtpHash(
  registrationId: string,
  otp: string,
  expectedHash: string
) {
  const actual = Buffer.from(hashOtp(registrationId, otp), "hex")
  const expected = Buffer.from(expectedHash, "hex")

  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function parsePendingRegistration(
  registrationId: string,
  raw: unknown
): PendingRegistration | null {
  const parsed = pendingRegistrationSchema.safeParse(raw)

  if (!parsed.success || parsed.data.registrationId !== registrationId) {
    return null
  }

  return parsed.data
}

async function withRegistrationLock<T>(
  store: RegistrationStore,
  registrationId: string,
  waitMs: number,
  fn: () => Promise<T>
): Promise<{ locked: true; value: T } | { locked: false }> {
  const token = randomUUID()
  const deadline = Date.now() + waitMs

  while (
    !(await store.tryAcquireLock(
      registrationId,
      token,
      REGISTRATION_LOCK_TTL_MS
    ))
  ) {
    if (Date.now() >= deadline) {
      return { locked: false }
    }

    await sleep(LOCK_RETRY_INTERVAL_MS)
  }

  try {
    return { locked: true, value: await fn() }
  } finally {
    try {
      await store.releaseLock(registrationId, token)
    } catch (error) {
      console.error(
        "[api] failed to release registration lock",
        error instanceof Error ? error.message : "unknown error"
      )
    }
  }
}

export async function registerPendingRegistration(
  input: RegisterInput,
  deps: RegistrationServiceDeps
) {
  const validated = registerSchema.parse(input)
  const generateId = deps.generateId ?? randomUUID
  const makeOtp = deps.generateOtp ?? generateOtp
  const registrationId = generateId()
  const userId = generateId()
  const passwordHash = await deps.hashPassword(validated.password)

  const registration = pendingRegistrationSchema.parse({
    userId,
    registrationId,
    name: validated.name,
    email: validated.email,
    passwordHash,
    role: validated.role,
  })

  const otp = makeOtp()
  const otpHash = hashOtp(registrationId, otp)

  // Only Redis receives the pending registration; PostgreSQL is untouched.
  await deps.store.savePendingRegistration(registration, otpHash)

  try {
    await deps.sendVerificationOtp({
      email: registration.email,
      otp,
      type: "email-verification",
    })
  } catch (error) {
    try {
      await deps.store.deletePendingRegistration(registrationId)
    } catch {
      // The keys expire on their own; surface the original delivery failure.
    }

    throw error
  }

  return {
    registrationId,
    email: registration.email,
    expiresIn: REGISTRATION_TTL_SECONDS,
    otpExpiresIn: OTP_TTL_SECONDS,
  }
}

export type VerifyOtpResult =
  | { status: "verified"; user: ProvisionedUser }
  | { status: "registration_expired" }
  | { status: "otp_expired" }
  | {
      status: "invalid_otp"
      attemptsRemaining: number
      retryAfterSeconds: number
    }
  | { status: "max_attempts" }
  | { status: "otp_used" }
  | { status: "verification_in_progress" }
  | { status: "duplicate_account" }

export interface VerifyOtpDeps extends RegistrationServiceDeps {
  provisionAccount: (
    registration: PendingRegistration
  ) => Promise<ProvisionedUser>
}

export async function verifyPendingRegistrationOtp(
  input: { registrationId: string; otp: string },
  deps: VerifyOtpDeps
): Promise<VerifyOtpResult> {
  const { registrationId, otp } = input

  const lock = await withRegistrationLock(
    deps.store,
    registrationId,
    deps.lockWaitMs ?? REGISTRATION_LOCK_WAIT_MS,
    async (): Promise<VerifyOtpResult> => {
      const rawRegistration =
        await deps.store.getPendingRegistration(registrationId)

      if (rawRegistration === null) {
        return { status: "registration_expired" }
      }

      // Re-validate the stored data before it is allowed to create records.
      const registration = parsePendingRegistration(
        registrationId,
        rawRegistration
      )

      if (!registration) {
        await deps.store.deletePendingRegistration(registrationId)
        return { status: "registration_expired" }
      }

      const otpState = await deps.store.getOtpState(registrationId)

      if (!otpState) {
        return { status: "otp_expired" }
      }

      if (otpState.status === "invalidated") {
        return { status: "max_attempts" }
      }

      if (otpState.status === "used") {
        return { status: "otp_used" }
      }

      if (otpState.status === "verifying") {
        return { status: "verification_in_progress" }
      }

      if (!verifyOtpHash(registrationId, otp, otpState.otpHash)) {
        const attempts = otpState.attempts + 1

        if (attempts >= MAX_REGISTRATION_OTP_ATTEMPTS) {
          const updated = await deps.store.updateOtpState(registrationId, {
            otpHash: "",
            attempts,
            status: "invalidated",
          })

          if (!updated) {
            return { status: "otp_expired" }
          }

          return { status: "max_attempts" }
        }

        const updated = await deps.store.updateOtpState(registrationId, {
          ...otpState,
          attempts,
        })

        if (!updated) {
          return { status: "otp_expired" }
        }

        const ttl = await deps.store.getOtpTtlSeconds(registrationId)

        return {
          status: "invalid_otp",
          attemptsRemaining: MAX_REGISTRATION_OTP_ATTEMPTS - attempts,
          retryAfterSeconds: Math.max(1, ttl),
        }
      }

      // Claim the OTP before creating DB records so concurrent requests cannot
      // both verify the same code and create duplicate accounts.
      const claimed = await deps.store.updateOtpState(registrationId, {
        otpHash: otpState.otpHash,
        attempts: otpState.attempts,
        status: "verifying",
      })

      if (!claimed) {
        return { status: "otp_expired" }
      }

      try {
        const user = await deps.provisionAccount(registration)

        try {
          await deps.store.updateOtpState(registrationId, {
            otpHash: "",
            attempts: otpState.attempts,
            status: "used",
          })
        } catch {
          // Deleting the keys below removes the OTP as well.
        }

        try {
          await deps.store.deletePendingRegistration(registrationId)
        } catch (error) {
          console.error(
            "[api] failed to cleanup registration keys",
            error instanceof Error ? error.message : "unknown error"
          )
        }

        return { status: "verified", user }
      } catch (error) {
        if (error instanceof DuplicateAccountError) {
          try {
            await deps.store.deletePendingRegistration(registrationId)
          } catch {
            // Keys expire on their own.
          }

          return { status: "duplicate_account" }
        }

        // Roll back to the active OTP state so the user can retry while the
        // registration and OTP are still valid.
        try {
          await deps.store.updateOtpState(registrationId, otpState)
        } catch (restoreError) {
          console.error(
            "[api] failed to restore OTP state",
            restoreError instanceof Error
              ? restoreError.message
              : "unknown error"
          )
        }

        throw error
      }
    }
  )

  if (!lock.locked) {
    return { status: "verification_in_progress" }
  }

  return lock.value
}

export type ResendOtpResult =
  | { status: "sent"; registrationId: string }
  | { status: "registration_expired" }
  | { status: "rate_limited"; retryAfter: number }
  | { status: "verification_in_progress" }

export async function resendRegistrationOtp(
  input: { registrationId: string },
  deps: RegistrationServiceDeps
): Promise<ResendOtpResult> {
  const { registrationId } = input

  const lock = await withRegistrationLock(
    deps.store,
    registrationId,
    deps.lockWaitMs ?? REGISTRATION_LOCK_WAIT_MS,
    async (): Promise<ResendOtpResult> => {
      const rawRegistration =
        await deps.store.getPendingRegistration(registrationId)

      if (rawRegistration === null) {
        return { status: "registration_expired" }
      }

      const registration = parsePendingRegistration(
        registrationId,
        rawRegistration
      )

      if (!registration) {
        await deps.store.deletePendingRegistration(registrationId)
        return { status: "registration_expired" }
      }

      const existingOtp = await deps.store.getOtpState(registrationId)

      if (existingOtp?.status === "used") {
        return { status: "registration_expired" }
      }

      const quota = await deps.store.consumeResendQuota(registrationId)

      if (quota.allowed === false) {
        return { status: "rate_limited", retryAfter: quota.retryAfter }
      }

      const makeOtp = deps.generateOtp ?? generateOtp
      const otp = makeOtp()

      // Replacing the OTP invalidates the previous code and resets attempts.
      // The registration data key is untouched, so its 10-minute TTL remains.
      await deps.store.replaceOtp(registrationId, hashOtp(registrationId, otp))

      await deps.sendVerificationOtp({
        email: registration.email,
        otp,
        type: "email-verification",
      })

      return { status: "sent", registrationId }
    }
  )

  if (!lock.locked) {
    return { status: "verification_in_progress" }
  }

  return lock.value
}
