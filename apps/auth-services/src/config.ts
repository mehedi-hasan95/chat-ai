// Comma-separated browser origins allowed to call this API.
// Keep in sync with TRUSTED_ORIGINS in packages/auth.
export const corsOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
