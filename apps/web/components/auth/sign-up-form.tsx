"use client"

import { useState } from "react"
import Link from "next/link"
import { Controller, useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { CircleAlertIcon, MailCheckIcon } from "lucide-react"
import { z } from "zod"
import {
  registerSchema,
  verifyEmailSchema,
  type VerifyEmailInput,
} from "@workspace/schemas"
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui/components/alert"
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
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/input-otp"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { Spinner } from "@workspace/ui/components/spinner"
import {
  registrationAction,
  resendOtpAction,
  verifyEmailAction,
  type AuthUser,
} from "@/actions/auth-action"
import { applyServerErrors } from "./apply-server-errors"

const signUpFormSchema = registerSchema
  .extend({
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

type SignUpFormInput = z.input<typeof signUpFormSchema>
type SignUpFormOutput = z.output<typeof signUpFormSchema>

const REGISTER_FIELDS = [
  "name",
  "email",
  "password",
  "confirmPassword",
  "role",
] as const

const OTP_FIELDS = ["otp", "registrationId"] as const

type RegistrationInfo = {
  registrationId: string
  email: string
  expiresIn: number
  otpExpiresIn: number
}

type VerifiedInfo = {
  message: string
  user: AuthUser
}

export function SignUpForm() {
  const [registration, setRegistration] = useState<RegistrationInfo | null>(
    null
  )
  const [verified, setVerified] = useState<VerifiedInfo | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [isResending, setIsResending] = useState(false)

  const registerForm = useForm<SignUpFormInput, unknown, SignUpFormOutput>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
      role: "user",
    },
  })

  const otpForm = useForm<VerifyEmailInput>({
    resolver: zodResolver(verifyEmailSchema),
    defaultValues: {
      registrationId: "",
      otp: "",
    },
  })

  const onRegister = registerForm.handleSubmit(async (values) => {
    setServerError(null)

    const result = await registrationAction({
      name: values.name,
      email: values.email,
      password: values.password,
      role: values.role,
    })

    if (!result.ok) {
      const applied = applyServerErrors(
        result,
        registerForm.setError,
        REGISTER_FIELDS
      )
      if (!applied) setServerError(result.message)
      return
    }

    setRegistration({
      registrationId: result.registrationId,
      email: result.email,
      expiresIn: result.expiresIn,
      otpExpiresIn: result.otpExpiresIn,
    })
    setResendMessage(null)
    otpForm.reset({ registrationId: result.registrationId, otp: "" })
  })

  const onVerify = otpForm.handleSubmit(async (values) => {
    setServerError(null)
    setResendMessage(null)

    const result = await verifyEmailAction(values)

    if (!result.ok) {
      const applied = applyServerErrors(result, otpForm.setError, OTP_FIELDS)
      if (!applied) setServerError(result.message)
      return
    }

    setVerified({
      message:
        result.message ||
        "Your account has been created and verified successfully.",
      user: result.user,
    })
  })

  const onResend = async () => {
    setServerError(null)
    setResendMessage(null)
    setIsResending(true)

    try {
      const result = await resendOtpAction({
        registrationId: otpForm.getValues("registrationId"),
      })

      if (!result.ok) {
        setServerError(result.message)
        return
      }

      setRegistration((current) =>
        current
          ? {
              ...current,
              registrationId: result.registrationId,
              otpExpiresIn: result.otpExpiresIn,
            }
          : current
      )
      otpForm.reset({ registrationId: result.registrationId, otp: "" })
      setResendMessage(
        result.message || "A new verification code has been sent to your email."
      )
    } finally {
      setIsResending(false)
    }
  }

  const backToRegistration = () => {
    setRegistration(null)
    setServerError(null)
    setResendMessage(null)
    otpForm.reset({ registrationId: "", otp: "" })
  }

  if (verified) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Email verified</CardTitle>
          <CardDescription>Your account is ready to use.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Alert>
            <MailCheckIcon />
            <AlertTitle>Account verified</AlertTitle>
            <AlertDescription>{verified.message}</AlertDescription>
          </Alert>
          <Button
            render={<Link href="/sign-in" />}
            nativeButton={false}
            className="w-full"
          >
            Continue to sign in
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (registration) {
    const {
      register: registerOtp,
      control: otpControl,
      formState: { isSubmitting: isVerifying },
    } = otpForm
    const busy = isVerifying || isResending
    const expiryMinutes = Math.max(
      1,
      Math.ceil(registration.otpExpiresIn / 60)
    )

    return (
      <Card>
        <form onSubmit={onVerify} noValidate className="contents">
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
          <CardContent>
            <FieldGroup>
              {serverError && (
                <Alert variant="destructive">
                  <CircleAlertIcon />
                  <AlertTitle>Unable to verify email</AlertTitle>
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              )}

              {resendMessage && (
                <Alert>
                  <AlertDescription>{resendMessage}</AlertDescription>
                </Alert>
              )}

              <input type="hidden" {...registerOtp("registrationId")} />

              <Controller
                control={otpControl}
                name="otp"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="otp">Verification code</FieldLabel>
                    <InputOTP
                      id="otp"
                      maxLength={6}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={busy}
                      aria-invalid={fieldState.invalid}
                      containerClassName="justify-center"
                    >
                      <InputOTPGroup>
                        {Array.from({ length: 6 }, (_, index) => (
                          <InputOTPSlot key={index} index={index} />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                    <FieldDescription>
                      Enter the 6-digit code sent to your email. It expires in{" "}
                      {expiryMinutes}{" "}
                      {expiryMinutes === 1 ? "minute" : "minutes"}.
                    </FieldDescription>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </FieldGroup>
          </CardContent>
          <CardFooter className="flex flex-col gap-3">
            <Button type="submit" className="w-full" disabled={busy}>
              {isVerifying && <Spinner data-icon="inline-start" />}
              Verify email
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={onResend}
              disabled={busy}
            >
              {isResending && <Spinner data-icon="inline-start" />}
              Resend code
            </Button>
            <Button
              type="button"
              variant="link"
              className="text-muted-foreground"
              onClick={backToRegistration}
              disabled={busy}
            >
              Use a different email
            </Button>
          </CardFooter>
        </form>
      </Card>
    )
  }

  const {
    control,
    register,
    formState: { errors, isSubmitting },
  } = registerForm

  return (
    <Card>
      <form onSubmit={onRegister} noValidate className="contents">
        <CardHeader>
          <CardTitle>Create an account</CardTitle>
          <CardDescription>
            Enter your details to get started.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            {serverError && (
              <Alert variant="destructive">
                <CircleAlertIcon />
                <AlertTitle>Unable to create account</AlertTitle>
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}

            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input
                id="name"
                type="text"
                placeholder="Your name"
                autoComplete="name"
                aria-invalid={!!errors.name}
                disabled={isSubmitting}
                {...register("name")}
              />
              <FieldError errors={[errors.name]} />
            </Field>

            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
                aria-invalid={!!errors.email}
                disabled={isSubmitting}
                {...register("email")}
              />
              <FieldError errors={[errors.email]} />
            </Field>

            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                placeholder="Create a password"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                disabled={isSubmitting}
                {...register("password")}
              />
              <FieldDescription>
                Use at least 6 characters.
              </FieldDescription>
              <FieldError errors={[errors.password]} />
            </Field>

            <Field data-invalid={!!errors.confirmPassword}>
              <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Confirm your password"
                autoComplete="new-password"
                aria-invalid={!!errors.confirmPassword}
                disabled={isSubmitting}
                {...register("confirmPassword")}
              />
              <FieldError errors={[errors.confirmPassword]} />
            </Field>

            <FieldSet>
              <FieldLegend variant="label">Role</FieldLegend>
              <FieldDescription>
                Select the role for this account.
              </FieldDescription>
              <Controller
                control={control}
                name="role"
                render={({ field, fieldState }) => (
                  <RadioGroup
                    name={field.name}
                    value={field.value}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={isSubmitting}
                    aria-invalid={fieldState.invalid}
                    className="flex flex-col gap-2"
                  >
                    <Field
                      orientation="horizontal"
                      data-invalid={fieldState.invalid}
                    >
                      <RadioGroupItem
                        id="role-user"
                        value="user"
                        disabled={isSubmitting}
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldLabel htmlFor="role-user" className="font-normal">
                        User
                      </FieldLabel>
                    </Field>
                    <Field
                      orientation="horizontal"
                      data-invalid={fieldState.invalid}
                    >
                      <RadioGroupItem
                        id="role-admin"
                        value="admin"
                        disabled={isSubmitting}
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldLabel htmlFor="role-admin" className="font-normal">
                        Admin
                      </FieldLabel>
                    </Field>
                    <FieldError errors={[fieldState.error]} />
                  </RadioGroup>
                )}
              />
            </FieldSet>
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Spinner data-icon="inline-start" />}
            Create account
          </Button>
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
      </form>
    </Card>
  )
}
