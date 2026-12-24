"use client"

import {
  registrationAction,
  resendOtpAction,
  verifyEmailAction,
} from "@/actions/auth-action"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { registerSchema } from "@workspace/schemas"
import { Button } from "@workspace/ui/components/button"
import { toast } from "sonner"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { FieldGroup } from "@workspace/ui/components/field"
import { ComboboxController } from "@workspace/ui/components/form/combobox-controller"
import { InputController } from "@workspace/ui/components/form/input-controller"
import { useState } from "react"
import { useForm } from "react-hook-form"
import z from "zod"
import { VerifyOtpForm } from "./verify-otp-form"
import { OtpStatus } from "@workspace/ui/components/modify/modify-otp"
import { useRouter } from "next/navigation"
import Link from "next/link"

export type OTP_MESSAGE_TYPE = {
  success: boolean
  error: string
  message: string
  code: string
  attemptsRemaining: number
}

const signUpFormSchema = registerSchema
  .extend({
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

export const RegisterPage = () => {
  const [step, setStep] = useState<"registration" | "otp">("registration")
  const [otpStatus, setOtpStatus] = useState<OtpStatus>("idle")
  const [otp, setOtp] = useState("")

  const route = useRouter()

  const form = useForm<z.input<typeof signUpFormSchema>>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: {
      email: "",
      name: "",
      password: "",
      confirmPassword: "",
      role: "user",
    },
  })

  const { mutate, isPending, data } = useMutation({
    mutationFn: registrationAction,
    onSuccess: (data) => {
      console.log(data)
      if (data.ok) {
        setStep("otp")
      }
    },
    onError: (error) => {
      console.log("error: ", error)
    },
  })
  const { mutate: verifyOtp, isPending: isOtpPending } = useMutation({
    mutationFn: verifyEmailAction,
    onMutate: () => {
      setOtpStatus("pending")
    },
    onSuccess: (result) => {
      const data = result.data as OTP_MESSAGE_TYPE

      // handle success first and exit
      if (data.success) {
        toast.success(data.message)
        form.reset()
        route.push("/sign-in")
        return
      }

      setOtpStatus("error")
      toast.error(data.message)

      // codes where retrying the OTP is pointless
      const mustRestart = [
        "OTP_INVALIDATED",
        "RATE_LIMITED",
        "ACCOUNT_EXISTS",
      ].includes(data.code)

      setTimeout(() => {
        setOtp("")
        setOtpStatus("idle")
        if (mustRestart) setStep("registration")
      }, 2000)
    },
    onError: () => {
      toast.error("Something went wrong")
      setOtpStatus("error")
    },
  })

  const { mutate: resetMutate, isPending: isResetPending } = useMutation({
    mutationFn: resendOtpAction,
    onSuccess: (data) => {
      if (data.code === "INVALID_PAYLOAD") {
        toast.error(data.message)
      }
      if (data.ok) {
        toast.success((data?.data as { message: string })?.message)
      }
    },
    onError: () => {
      toast.error("Something went wrong")
    },
  })
  function onSubmit(data: z.input<typeof signUpFormSchema>) {
    mutate(data)
  }

  return (
    <>
      {step === "registration" ? (
        <Card className="w-full sm:max-w-md">
          <CardHeader>
            <CardTitle>Register Your Account</CardTitle>
            <CardDescription>
              Create an account and enjoy AI with us
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form id="form-rhf-demo" onSubmit={form.handleSubmit(onSubmit)}>
              <FieldGroup>
                <InputController
                  control={form.control}
                  name="name"
                  title="Name"
                  placeholder="e.g. John Doe"
                />
                <InputController
                  control={form.control}
                  name="email"
                  title="Email"
                  placeholder="e.g. you@domain.com"
                  inputTypes="email"
                />
                <ComboboxController
                  control={form.control}
                  name="role"
                  options={[
                    { label: "User", value: "user" },
                    { label: "Admin", value: "admin" },
                  ]}
                />
                <InputController
                  control={form.control}
                  name="password"
                  title="Password"
                  placeholder="******"
                  inputTypes="password"
                />
                <InputController
                  control={form.control}
                  name="confirmPassword"
                  title="Confirm Password"
                  placeholder="******"
                  inputTypes="password"
                />
              </FieldGroup>
            </form>
          </CardContent>
          <CardFooter className="flex flex-col space-y-4">
            <div className="flex w-full gap-1">
              <Button
                className="flex-1"
                type="button"
                variant="outline"
                onClick={() => form.reset()}
              >
                Reset
              </Button>

              <Button
                className="flex-1"
                type="submit"
                form="form-rhf-demo"
                disabled={isPending}
              >
                Register
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                href="/sign-in"
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      ) : (
        <VerifyOtpForm
          otp={otp as string}
          setOTP={setOtp}
          status={otpStatus}
          onSubmit={() => {
            verifyOtp({
              otp: otp,
              registrationId: (data?.data as { registrationId: string })
                ?.registrationId,
            })
          }}
          setStep={setStep}
          onReset={() =>
            resetMutate({
              registrationId: (data?.data as { registrationId: string })
                ?.registrationId,
            })
          }
          disabled={isResetPending || isOtpPending}
        />
      )}
    </>
  )
}
