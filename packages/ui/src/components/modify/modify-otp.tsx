"use client"

import * as React from "react"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@workspace/ui/components/input-otp"

export type OtpStatus = "idle" | "pending" | "success" | "error"

type Props = {
  otp: string
  setOtp: React.Dispatch<React.SetStateAction<string>>
  status?: OtpStatus
  disabled?: boolean
  onComplete?: (otp: string) => void
}

const RADIUS = 55
// Distance from each slot's center to the row's center.
// Based on: slot 44px, gap 8px, separator 16px (row width 328px).
const TO_CENTER = [142, 98, 22, -22, -98, -142]

function slotStyle(index: number) {
  const angle = ((index * 60 - 90) * Math.PI) / 180
  const center = TO_CENTER[index]!
  return {
    "--c": `${center}px`,
    "--x": `${center + RADIUS * Math.cos(angle)}px`,
    "--y": `${RADIUS * Math.sin(angle)}px`,
  } as React.CSSProperties
}

export const ModifyOtp = ({
  otp,
  setOtp,
  status = "idle",
  disabled = false,
  onComplete,
}: Props) => {
  const slot = (index: number) => (
    <InputOTPSlot index={index} className="otp-slot" style={slotStyle(index)} />
  )

  return (
    <div
      className="otp-root flex flex-col items-center gap-2"
      data-status={status}
    >
      <div className="relative flex h-40 items-center">
        <InputOTP
          maxLength={6}
          value={otp}
          onChange={setOtp}
          onComplete={onComplete}
          disabled={disabled || status !== "idle"}
          inputMode="numeric"
          aria-label="One-time code"
          containerClassName="otp-row"
        >
          <InputOTPGroup>
            {slot(0)}
            {slot(1)}
          </InputOTPGroup>
          <InputOTPSeparator className="otp-sep" />
          <InputOTPGroup>
            {slot(2)}
            {slot(3)}
          </InputOTPGroup>
          <InputOTPSeparator className="otp-sep" />
          <InputOTPGroup>
            {slot(4)}
            {slot(5)}
          </InputOTPGroup>
        </InputOTP>
        {(status === "success" || status === "error") && (
          <svg
            key={status}
            className="otp-result"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            {status === "success" ? (
              <path pathLength={1} d="M5 13l4 4L19 7" />
            ) : (
              <path pathLength={1} d="M6 6l12 12M18 6 6 18" />
            )}
          </svg>
        )}
      </div>
    </div>
  )
}
