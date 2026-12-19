import { Hono, type Handler } from "hono"
import { sql } from "drizzle-orm"
import { db } from "@workspace/db"
import { auth } from "@workspace/auth"
import { logger } from "hono/logger"
import { secureHeaders } from "hono/secure-headers"
import { cors } from "hono/cors"
import { corsOrigins } from "./config.js"

// Return the current session, or 401 when the user is not logged in.
const checkLogin: Handler = async (c) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  })

  if (!session) {
    return c.json({ error: "Unauthorized" }, 401)
  }

  c.header("Cache-Control", "no-store")
  return c.json({ user: session.user, session: session.session })
}

// Better Auth client-compatible session endpoint (returns null when logged out).
const getSession: Handler = async (c) => {
  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  })

  c.header("Cache-Control", "no-store")
  return c.json(session)
}

// Invalidate the current session and forward cookie clearing headers.
const logout: Handler = async (c) => {
  const result = await auth.api.signOut({
    headers: c.req.raw.headers,
    returnHeaders: true,
  })

  for (const cookie of result.headers.getSetCookie()) {
    c.header("set-cookie", cookie, { append: true })
  }

  return c.json(result.response)
}

const app = new Hono()
  .use(logger())
  .use(secureHeaders())
  .use(
    cors({
      origin: (origin) => (corsOrigins.includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      credentials: true,
      maxAge: 600,
    })
  )
  .get("/", (c) => {
    return c.text("Welcome Mehedi")
  })
  .get("/health/db", async (c) => {
    try {
      await db.execute(sql`select 1`)
      return c.json({ status: "ok", db: "up" })
    } catch (error) {
      console.error("[api] database health check failed", error)
      return c.json({ status: "error", db: "down" }, 503)
    }
  })
  // Check whether the caller has a valid session (login status).
  .get("/api/me", async (c) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })

    if (!session) {
      return c.json({ error: "Unauthorized" }, 401)
    }

    c.header("Cache-Control", "no-store")

    return c.json(
      {
        user: session.user,
        session: session.session,
      },
      200
    )
  })

  .notFound((c) => c.json({ error: "Not Found" }, 404))
  .onError((error, c) => {
    console.error("[api] unhandled error", error)
    return c.json({ error: "Internal Server Error" }, 500)
  })

export type AppType = typeof app

export default app
