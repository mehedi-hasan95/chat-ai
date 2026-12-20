import { hcWithType } from "auth-services/client"

// Server-only base URL. This client runs inside Server Actions / Route
// Handlers, where `credentials: "include"` is a no-op: cookies set by the auth
// service are NOT forwarded to the user's browser. Cookie-setting flows
// (sign-in, sign-out) must be called from the browser or proxied by a Route
// Handler that re-emits `Set-Cookie`.
const baseUrl = (
  process.env.AUTH_API_URL ??
  process.env.NEXT_PUBLIC_AUTH_API_URL ??
  "http://localhost:3001"
).replace(/\/+$/, "")

export const authApi = hcWithType(baseUrl)
