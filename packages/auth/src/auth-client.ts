import { createAuthClient } from "better-auth/react"
import { organizationClient, twoFactorClient } from "better-auth/client/plugins"

export const authClient = createAuthClient({
  plugins: [twoFactorClient(), organizationClient()],
})

export const {
  signIn,
  signUp,
  signOut,
  useSession,
  getSession,
  twoFactor,
  organization,
} = authClient

export type ClientSession = typeof authClient.$Infer.Session
