"use server"

import { authApi } from "@/lib/authApi"
import { signInSchema } from "@workspace/schemas"
import { cookies } from "next/headers"
import z from "zod"
import { parse } from "set-cookie-parser"

export const signInAction = async (values: z.input<typeof signInSchema>) => {
  const validateData = signInSchema.safeParse(values)

  if (!validateData.success) {
    return {
      error: "Invalid payload",
      code: "INVALID_DATA",
      message: "Invalid payload",
      success: false,
    }
  }

  try {
    const response = await authApi.api.auth["sign-in"].$post({
      json: validateData.data,
    })

    const cookieStore = await cookies()

    for (const c of parse(response.headers.getSetCookie())) {
      cookieStore.set(c.name, c.value, {
        httpOnly: c.httpOnly,
        secure: c.secure,
        sameSite: "lax",
        path: c.path ?? "/",
        maxAge: c.maxAge,
        expires: c.expires,
        // no domain: the cookie belongs to your frontend
      })
    }

    const data = await response.json()
    return { ok: response.ok, data }
  } catch (error) {
    console.error("Sign-in error:", error)
    return { error: "Something went wrong. Please try again." }
  }
}
