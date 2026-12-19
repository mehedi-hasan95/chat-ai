import { rateLimitWithBlock, redis } from "@workspace/redis"
import {
  OTP_TTL_SECONDS,
  REGISTRATION_TTL_SECONDS,
  RESEND_OTP_BLOCK_SECONDS,
  RESEND_OTP_MAX_ATTEMPTS,
  RESEND_OTP_WINDOW_SECONDS,
  otpStateSchema,
  pendingRegistrationSchema,
  type OtpState,
  type PendingRegistration,
  type RegistrationStore,
} from "./registration.js"

const REGISTRATION_DATA_PREFIX = "registration:pending:"
const REGISTRATION_OTP_PREFIX = "registration:otp:"
const REGISTRATION_LOCK_PREFIX = "registration:lock:"
const RESEND_QUOTA_PREFIX = "registration:resend:"

// HSET does not modify the key TTL. Only update when the OTP key still exists
// so an expired OTP can never be resurrected without an expiry.
const UPDATE_OTP_STATE_SCRIPT = `
if redis.call("EXISTS", KEYS[1]) == 0 then
  return 0
end
redis.call("HSET", KEYS[1], "otpHash", ARGV[1], "attempts", ARGV[2], "status", ARGV[3])
return 1
`

const RELEASE_LOCK_SCRIPT = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`

function dataKey(registrationId: string) {
  return `${REGISTRATION_DATA_PREFIX}${registrationId}`
}

function otpKey(registrationId: string) {
  return `${REGISTRATION_OTP_PREFIX}${registrationId}`
}

function lockKey(registrationId: string) {
  return `${REGISTRATION_LOCK_PREFIX}${registrationId}`
}

function assertTransactionSucceeded(results: unknown) {
  if (!results) {
    throw new Error("Redis transaction was not executed")
  }

  if (!Array.isArray(results)) return

  for (const entry of results) {
    if (entry instanceof Error) throw entry

    if (Array.isArray(entry) && entry[0]) {
      throw entry[0]
    }
  }
}

export class RedisRegistrationStore implements RegistrationStore {
  async savePendingRegistration(
    registration: PendingRegistration,
    otpHash: string
  ) {
    const results = await redis
      .multi()
      .set(
        dataKey(registration.registrationId),
        JSON.stringify(registration),
        "EX",
        REGISTRATION_TTL_SECONDS
      )
      .del(otpKey(registration.registrationId))
      .hset(
        otpKey(registration.registrationId),
        "otpHash",
        otpHash,
        "attempts",
        "0",
        "status",
        "active"
      )
      .expire(otpKey(registration.registrationId), OTP_TTL_SECONDS)
      .exec()

    assertTransactionSucceeded(results)
  }

  async getPendingRegistration(
    registrationId: string
  ): Promise<PendingRegistration | null> {
    const raw = await redis.get(dataKey(registrationId))

    if (raw === null) return null

    try {
      const parsed: unknown = JSON.parse(raw)
      const result = pendingRegistrationSchema.safeParse(parsed)

      if (!result.success) {
        await redis.del(dataKey(registrationId), otpKey(registrationId))
        return null
      }

      return result.data
    } catch {
      await redis.del(dataKey(registrationId), otpKey(registrationId))
      return null
    }
  }

  async deletePendingRegistration(registrationId: string) {
    const resendKey = `${RESEND_QUOTA_PREFIX}${registrationId}`

    await redis.del(
      dataKey(registrationId),
      otpKey(registrationId),
      `rl:count:${resendKey}`,
      `rl:block:${resendKey}`
    )
  }

  async getOtpState(registrationId: string): Promise<OtpState | null> {
    const raw = await redis.hgetall(otpKey(registrationId))

    if (!raw || Object.keys(raw).length === 0) return null

    const result = otpStateSchema.safeParse({
      otpHash: raw.otpHash ?? "",
      attempts: Number(raw.attempts),
      status: raw.status,
    })

    if (!result.success) {
      await redis.del(otpKey(registrationId))
      return null
    }

    return result.data
  }

  async replaceOtp(registrationId: string, otpHash: string) {
    const results = await redis
      .multi()
      .del(otpKey(registrationId))
      .hset(
        otpKey(registrationId),
        "otpHash",
        otpHash,
        "attempts",
        "0",
        "status",
        "active"
      )
      .expire(otpKey(registrationId), OTP_TTL_SECONDS)
      .exec()

    assertTransactionSucceeded(results)
  }

  async updateOtpState(registrationId: string, state: OtpState) {
    const result = await redis.eval(
      UPDATE_OTP_STATE_SCRIPT,
      1,
      otpKey(registrationId),
      state.otpHash,
      String(state.attempts),
      state.status
    )

    return Number(result) === 1
  }

  async getOtpTtlSeconds(registrationId: string) {
    const ttl = await redis.ttl(otpKey(registrationId))

    return ttl > 0 ? ttl : 0
  }

  async tryAcquireLock(registrationId: string, token: string, ttlMs: number) {
    const result = await redis.set(
      lockKey(registrationId),
      token,
      "PX",
      ttlMs,
      "NX"
    )

    return result === "OK"
  }

  async releaseLock(registrationId: string, token: string) {
    await redis.eval(RELEASE_LOCK_SCRIPT, 1, lockKey(registrationId), token)
  }

  async consumeResendQuota(registrationId: string) {
    return rateLimitWithBlock({
      key: `${RESEND_QUOTA_PREFIX}${registrationId}`,
      max: RESEND_OTP_MAX_ATTEMPTS,
      window: RESEND_OTP_WINDOW_SECONDS,
      blockFor: RESEND_OTP_BLOCK_SECONDS,
    })
  }
}

export const registrationStore = new RedisRegistrationStore()
