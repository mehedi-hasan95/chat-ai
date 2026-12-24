import { authApi } from "@/lib/authApi"
import {
  registerSchema,
  resendOtpSchema,
  signInSchema,
  verifyEmailSchema,
} from "@workspace/schemas"
import z from "zod"

export const registrationAction = async (
  values: z.input<typeof registerSchema>
) => {
  const validateData = registerSchema.safeParse(values)

  if (!validateData.success) {
    return { error: "Invalid payload" }
  }

  try {
    const response = await authApi.api.auth.register.$post({
      json: { ...validateData.data },
    })

    const data = await response.json()

    return {
      ok: response.ok,
      data,
    }
  } catch (error) {
    console.error("Registration error:", error)

    return {
      error: "Something went wrong. Please try again.",
    }
  }
}

export const verifyEmailAction = async (
  values: z.infer<typeof verifyEmailSchema>
) => {
  const validateData = verifyEmailSchema.safeParse(values)

  if (!validateData.success) {
    return { error: "Invalid payload" }
  }

  try {
    const response = await authApi.api.auth["email-otp"]["verify-email"].$post({
      json: { ...validateData.data },
    })

    const data = await response.json()

    return {
      ok: response.ok,
      data,
    }
  } catch (error) {
    console.error("Registration error:", error)

    return {
      error: "Something went wrong. Please try again.",
    }
  }
}

export const resendOtpAction = async (
  values: z.infer<typeof resendOtpSchema>
) => {
  const validateData = resendOtpSchema.safeParse(values)

  if (!validateData.success) {
    return {
      code: "INVALID_PAYLOAD",
      message: "Invalid payload",
      success: false,
    }
  }

  try {
    const response = await authApi.api.auth["resend-otp"].$post({
      json: { ...validateData.data },
    })
    const data = await response.json()

    return {
      ok: response.ok,
      data,
    }
  } catch (error) {
    console.error("Registration error:", error)

    return {
      error: "Something went wrong. Please try again.",
    }
  }
}

export const signInAction = async (values: z.input<typeof signInSchema>) => {
  const validateData = signInSchema.safeParse(values)

  if (!validateData.success) {
    return { error: "Invalid payload" }
  }

  try {
    const response = await authApi.api.auth["sign-in"].$post(
      {
        json: { ...validateData.data },
      },
      { init: { credentials: "include" } }
    )
    const data = await response.json()

    return {
      ok: response.ok,
      data,
    }
  } catch (error) {
    console.error("Registration error:", error)

    return {
      error: "Something went wrong. Please try again.",
    }
  }
}

// export const signOutAction = async () => {
//   try {
//     const h = await headers()
//     const response = await authApi.api.auth["sign-out"].$post(undefined, {
//       headers: { cookie: h.get("cookie") ?? "" },
//     })
//     const data = await response.json()

//     return {
//       ok: response.ok,
//       data,
//     }
//   } catch (error) {
//     console.error("Registration error:", error)

//     return {
//       error: "Something went wrong. Please try again.",
//     }
//   }
// }

// export const getSessionAction = async () => {
//   try {
//     const h = await headers()

//     const response = await authApi.api.me.$get(
//       {},
//       { headers: { cookie: h.get("cookie") ?? "" } }
//     )

//     if (!response.ok) {
//       return { ok: false as const, data: null }
//     }

//     const data = await response.json()
//     return { ok: true as const, data }
//   } catch (error) {
//     console.error("Get session error:", error)
//     return {
//       ok: false as const,
//       error: "Something went wrong. Please try again.",
//     }
//   }
// }
