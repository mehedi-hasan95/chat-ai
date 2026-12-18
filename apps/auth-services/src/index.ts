import { Hono } from "hono"
import { sql } from "drizzle-orm"
import { db } from "@workspace/db"

const app = new Hono()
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

export default app
