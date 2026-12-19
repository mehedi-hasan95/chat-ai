import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { db, schema } from "@workspace/db"
import {
  DuplicateAccountError,
  type PendingRegistration,
  type ProvisionedUser,
} from "./registration.js"

export function isUniqueViolation(error: unknown) {
  let current: unknown = error

  while (current && typeof current === "object") {
    if ("code" in current && current.code === "23505") return true

    current = "cause" in current ? current.cause : undefined
  }

  return false
}

type DatabaseClient = Pick<typeof db, "transaction">

export function createAccountProvisioner(database: DatabaseClient = db) {
  return async function provisionAccount(
    registration: PendingRegistration
  ): Promise<ProvisionedUser> {
    const now = new Date()

    try {
      await database.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.email, registration.email))
          .limit(1)

        if (existing) {
          throw new DuplicateAccountError()
        }

        await tx.insert(schema.user).values({
          id: registration.userId,
          name: registration.name,
          email: registration.email,
          emailVerified: true,
          image: null,
          role: registration.role,
          createdAt: now,
          updatedAt: now,
        })

        await tx.insert(schema.account).values({
          id: randomUUID(),
          accountId: registration.userId,
          providerId: "credential",
          userId: registration.userId,
          password: registration.passwordHash,
          createdAt: now,
          updatedAt: now,
        })
      })
    } catch (error) {
      if (error instanceof DuplicateAccountError || isUniqueViolation(error)) {
        throw new DuplicateAccountError()
      }

      throw error
    }

    return {
      id: registration.userId,
      name: registration.name,
      email: registration.email,
      emailVerified: true,
      image: null,
      role: registration.role,
      createdAt: now,
      updatedAt: now,
    }
  }
}

export const provisionAccount = createAccountProvisioner()
