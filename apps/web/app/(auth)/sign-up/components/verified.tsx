"use client"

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
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { MailCheckIcon } from "lucide-react"
import Link from "next/link"
import type { VerifiedInfo } from "./types"

type VerifiedProps = {
  info: VerifiedInfo
}

export const Verified = ({ info }: VerifiedProps) => {
  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Email verified</CardTitle>
        <CardDescription>Your account is ready to use.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Alert>
          <MailCheckIcon />
          <AlertTitle>Account verified</AlertTitle>
          <AlertDescription>{info.message}</AlertDescription>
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
