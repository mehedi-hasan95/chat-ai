import { z } from "zod"

// Keep validation deliberately simple (NIST-style length rules, no character
// composition requirements). Better Auth applies the same minimum password
// length, so the API rejects bad input before doing any hashing.
const email = z
  .email("Enter a valid email address")
  .max(254)
  .trim()
  .toLowerCase()

const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(100, "Name is too long"),
  email,
  password,
  role: z.enum(["user", "admin"]).default("user"),
})

const registrationId = z
  .string()
  .trim()
  .min(1, "Registration identifier is required")
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid registration identifier")

const otp = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit verification code")

export const verifyEmailSchema = z.object({
  registrationId,
  otp,
})

export const resendOtpSchema = z.object({
  registrationId,
})

export const signInSchema = z.object({
  email,
  // Do not enforce the registration minimum here: existing passwords may be
  // shorter, and a generic error is returned either way.
  password: z.string().min(1, "Password is required").max(128),
  rememberMe: z.boolean().optional(),
})

export type RegisterInput = z.infer<typeof registerSchema>
export type SignInInput = z.infer<typeof signInSchema>
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>
export type ResendOtpInput = z.infer<typeof resendOtpSchema>
