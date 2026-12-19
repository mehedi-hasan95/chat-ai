import { db, schema } from "@workspace/db"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { emailOTP, organization, twoFactor } from "better-auth/plugins"
import { createSecondaryStorage } from "@workspace/redis"
import { hashPassword as hashPasswordWithBetterAuth } from "better-auth/crypto"

export const userRoles = ["super_admin", "admin", "moderator", "user"] as const
export type VerificationOtpType =
  "sign-in" | "email-verification" | "forget-password" | "change-email"
/** Hash a password using Better Auth's algorithm so sign-in can verify it. */
export const hashPassword = hashPasswordWithBetterAuth

export async function sendVerificationOtp({
  email,
  otp,
  type,
}: {
  email: string
  otp: string
  type: VerificationOtpType
}) {
  console.log({ email, otp, type })
}

export type UserRole = (typeof userRoles)[number]
export const auth = betterAuth({
  appName: "chat-ai",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // Refuse password sign-in until the email address is verified.
    requireEmailVerification: true,
  },
  emailVerification: {
    // Send the verification code as soon as the account is created.
    sendOnSignUp: true,
  },

  user: {
    additionalFields: {
      role: {
        // Server-owned: clients can read it but never set it.
        type: [...userRoles],
        required: false,
        defaultValue: "user",
        input: false,
      },
    },
  },

  disabledPaths: ["/sign-up/email", "/sign-in/email"],

  secondaryStorage: createSecondaryStorage("auth:"),

  rateLimit: {
    enabled: true, // by default it's only on in production
    window: 60, // seconds
    max: 100, // requests per window
    storage: "secondary-storage",
  },

  advanced: {
    cookiePrefix: "chat-ai",
    defaultCookieAttributes: {
      sameSite: "lax",
    },
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
    },
  },

  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 300, // 5 minutes
      storeOTP: "hashed",
      // Use an OTP instead of the default verification link.
      overrideDefaultEmailVerification: true,
      async sendVerificationOTP({ email, otp, type }) {
        console.log({ email, otp, type })
      },
    }),
    twoFactor({ issuer: "chat-ai" }),
    organization(),
  ],
})
