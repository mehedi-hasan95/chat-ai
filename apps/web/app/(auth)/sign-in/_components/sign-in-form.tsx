"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { signInSchema } from "@workspace/schemas"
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
import { InputController } from "@workspace/ui/components/form/input-controller"
import { CheckboxController } from "@workspace/ui/components/form/checkbox-controller"
import Link from "next/link"
import { useForm } from "react-hook-form"
import z from "zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { LoadingButton } from "@workspace/ui/components/common/loading-button"
import { OTP_MESSAGE_TYPE } from "../../sign-up/components/sign-up"
import { useRouter } from "next/navigation"
import { signInAction } from "@/actions/auth-server-action"

export const SignInForm = () => {
  const router = useRouter()
  const form = useForm<z.input<typeof signInSchema>>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: true,
    },
  })

  const queryClient = useQueryClient()
  const { mutate, isPending } = useMutation({
    mutationFn: signInAction,
    onSuccess: async (result) => {
      if ("error" in result || !result.data) {
        toast.error(
          ("error" in result ? result.error : undefined) ??
            "Something went wrong. Please try again."
        )
        return
      }

      const data = result.data as OTP_MESSAGE_TYPE
      if (data.code === "INVALID_CREDENTIALS" || data.code === "RATE_LIMITED") {
        toast.error(data.message)
        return
      }
      if (data.success) {
        toast.success(data.message)
        await queryClient.invalidateQueries({ queryKey: ["session"] })
        router.push("/")
      }
    },
    onError: (error) => {
      toast.error("Something went wrong")
    },
  })
  function onSubmit(data: z.input<typeof signInSchema>) {
    mutate(data)
  }
  return (
    <Card>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>
            Welcome back! Enter your details to continue.
          </CardDescription>
        </CardHeader>
        <CardContent className="my-5">
          <FieldGroup>
            <InputController
              control={form.control}
              name="email"
              inputTypes="email"
              title="Email"
              placeholder="you@domain.com"
            />
            <InputController
              control={form.control}
              name="password"
              inputTypes="password"
              title="Password"
              placeholder="******"
            />
            <CheckboxController
              control={form.control}
              name="rememberMe"
              title="Remember Me?"
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          {isPending ? (
            <LoadingButton className="w-full" />
          ) : (
            <Button type="submit" className="w-full">
              Sign in
            </Button>
          )}
          <p className="text-sm text-muted-foreground">
            Don&apos;t have an account?
            <Link
              href="/sign-up"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Sign up
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  )
}
