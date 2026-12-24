"use client"

import { resendOtpAction, verifyEmailAction } from "@/actions/auth-action"
import { useMutation } from "@tanstack/react-query"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  ModifyOtp,
  type OtpStatus,
} from "@workspace/ui/components/modify/modify-otp"
import { Spinner } from "@workspace/ui/components/spinner"
import { CircleAlertIcon, MailCheckIcon } from "lucide-react"
import Link from "next/link"
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react"
import {
  getActionErrorMessage,
  type RegistrationInfo,
  type VerifiedInfo,
} from "./types"

// How long the error animation stays on screen before the input re-enables.
const ERROR_RESET_MS = 1600
// Let the success animation finish before swapping to the verified screen.
const SUCCESS_DELAY_MS = 900

type VerifyOtpProps = {
  registration: RegistrationInfo
  onVerified: (info: VerifiedInfo) => void
  onBack: () => void
}

export const VerifyOtp = ({
  registration,
  onVerified,
  onBack,
}: VerifyOtpProps) => {
  const [otp, setOtp] = useState("")
  const [status, setStatus] = useState<OtpStatus>("idle")
  const [error, setError] = useState<string | null>(null)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [otpExpiresIn, setOtpExpiresIn] = useState(registration.otpExpiresIn)

  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = () => {
    if (resetTimer.current) {
      clearTimeout(resetTimer.current)
      resetTimer.current = null
    }

    if (successTimer.current) {
      clearTimeout(successTimer.current)
      successTimer.current = null
    }
  }

  useEffect(() => clearTimers, [])

  const verifyMutation = useMutation({
    mutationFn: verifyEmailAction,
    onSuccess: (result) => {
      if (!("data" in result) || !result.ok) {
        showError(
          getActionErrorMessage(
            result,
            "Unable to verify email. Please try again."
          )
        )
        return
      }

      const data = result.data

      if (!("success" in data) || !data.success) {
        showError(
          getActionErrorMessage(
            result,
            "Unable to verify email. Please try again."
          )
        )
        return
      }

      setError(null)
      setStatus("success")
      successTimer.current = setTimeout(() => {
        onVerified({ message: data.message, email: registration.email })
      }, SUCCESS_DELAY_MS)
    },
    onError: (mutationError) => {
      showError(
        mutationError instanceof Error
          ? mutationError.message
          : "Something went wrong. Please try again."
      )
    },
  })

  const resendMutation = useMutation({
    mutationFn: () =>
      resendOtpAction({ registrationId: registration.registrationId }),
    onSuccess: (result) => {
      if (!("data" in result) || !result.ok) {
        setResendMessage(null)
        setError(
          getActionErrorMessage(
            result,
            "Unable to resend the code. Please try again."
          )
        )
        return
      }

      const data = result.data

      if (!("success" in data) || !data.success) {
        setResendMessage(null)
        setError(
          getActionErrorMessage(
            result,
            "Unable to resend the code. Please try again."
          )
        )
        return
      }

      clearTimers()
      setError(null)
      setOtp("")
      setStatus("idle")
      setOtpExpiresIn(data.otpExpiresIn)
      setResendMessage(
        data.message || "A new verification code has been sent to your email."
      )
    },
    onError: (mutationError) => {
      setResendMessage(null)
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : "Something went wrong. Please try again."
      )
    },
  })

  function showError(message: string) {
    clearTimers()
    setStatus("error")
    setError(message)
    resetTimer.current = setTimeout(() => {
      setStatus("idle")
      setOtp("")
      resetTimer.current = null
    }, ERROR_RESET_MS)
  }

  function verify(code: string) {
    if (code.length !== 6) return
    if (verifyMutation.isPending || status !== "idle") return

    clearTimers()
    setError(null)
    setResendMessage(null)
    setStatus("pending")
    verifyMutation.mutate({
      registrationId: registration.registrationId,
      otp: code,
    })
  }

  const handleOtpChange: Dispatch<SetStateAction<string>> = (value) => {
    setOtp(value)

    if (error) setError(null)
    if (resendMessage) setResendMessage(null)
  }

  const expiryMinutes = Math.max(1, Math.ceil(otpExpiresIn / 60))
  const busy =
    status === "pending" || verifyMutation.isPending || resendMutation.isPending
  const canSubmit = status === "idle" && otp.length === 6 && !busy

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Verify your email</CardTitle>
        <CardDescription>
          We sent a 6-digit verification code to{" "}
          <span className="font-medium text-foreground">
            {registration.email}
          </span>
          .
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Unable to verify email</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {resendMessage && (
          <Alert>
            <MailCheckIcon />
            <AlertDescription>{resendMessage}</AlertDescription>
          </Alert>
        )}

        <ModifyOtp
          otp={otp}
          setOtp={handleOtpChange}
          status={status}
          onComplete={verify}
        />

        <p className="text-center text-sm text-muted-foreground">
          The code expires in {expiryMinutes}{" "}
          {expiryMinutes === 1 ? "minute" : "minutes"}.
        </p>
      </CardContent>
      <CardFooter className="flex flex-col gap-3">
        <Button
          type="button"
          className="w-full"
          disabled={!canSubmit}
          onClick={() => verify(otp)}
        >
          {busy && <Spinner data-icon="inline-start" />}
          Verify email
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={busy}
          onClick={() => resendMutation.mutate()}
        >
          {resendMutation.isPending && <Spinner data-icon="inline-start" />}
          Resend code
        </Button>
        <Button
          type="button"
          variant="link"
          className="text-muted-foreground"
          disabled={busy}
          onClick={onBack}
        >
          Use a different email
        </Button>
        <p className="text-sm text-muted-foreground">
          Already verified?{" "}
          <Link
            href="/sign-in"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </CardFooter>
    </Card>
  )
}
