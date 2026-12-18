import "dotenv/config"
import { drizzle } from "drizzle-orm/node-postgres"
import * as schema from "./index.schema.js"
import { relations } from "./schema/relations.js"

export { schema }

export const db = drizzle(process.env.DATABASE_URL!, { relations })
