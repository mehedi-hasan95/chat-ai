"use client"

import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  ModifyOtp,
  OtpStatus,
} from "@workspace/ui/components/modify/modify-otp"
import { ArrowLeft, Loader2, RotateCw, ShieldCheck } from "lucide-react"
import Link from "next/link"

interface Props {
  setOTP: React.Dispatch<React.SetStateAction<string>>
  otp: string
  status?: OtpStatus
  onSubmit: () => void
  disabled?: boolean
  setStep: React.Dispatch<React.SetStateAction<"registration" | "otp">>
  onReset: () => void
}
export const VerifyOtpForm = ({
  otp,
  setOTP,
  status,
  onSubmit,
  setStep,
  onReset,
  disabled,
}: Props) => {
  return (
    <Card className="mx-auto w-full max-w-sm rounded-2xl shadow-lg">
      <CardHeader className="items-center justify-items-center gap-2 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ShieldCheck className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-2xl tracking-tight">
          Verify your OTP
        </CardTitle>
        <CardDescription>
          Enter the 6-digit code we sent to your email.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="flex justify-center">
          <ModifyOtp otp={otp} setOtp={setOTP} status={status} />
        </div>

        <Button
          size="lg"
          className="w-full disabled:pointer-events-auto disabled:cursor-not-allowed"
          onClick={onSubmit}
          // disabled={busy || otp.length !== 6}
          disabled={status === "idle" || disabled || otp.length !== 6}
        >
          Verify code
        </Button>

        <div className="grid grid-cols-2 gap-3">
          <Button variant="ghost" onClick={() => setStep("registration")}>
            <ArrowLeft className="size-4" aria-hidden />
            Change email
          </Button>

          <Button
            variant="outline"
            onClick={onReset}
            className="tabular-nums disabled:pointer-events-none disabled:cursor-not-allowed"
            disabled={disabled}
          >
            {disabled ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RotateCw className="size-4" aria-hidden />
            )}
            Reset OTP
          </Button>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href="/sign-in"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}
