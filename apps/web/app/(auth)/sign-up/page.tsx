import type { Metadata } from "next"
import { RegisterPage } from "./components/sign-up"

export const metadata: Metadata = {
  title: "Sign up",
}

const Page = () => {
  // return <SignUpForm />
  return <RegisterPage />
}

export default Page
