"use client"

import { Controller, Control, FieldValues, Path } from "react-hook-form"
import { cn } from "cn"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Textarea } from "@workspace/ui/components/textarea"

interface Props<T extends FieldValues> {
  name: Path<T>
  control: Control<T>
  title?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  onChange?: (value: string) => void
  hideTitle?: boolean
  rows?: number
}

export const TextareaController = <T extends FieldValues>({
  name,
  control,
  title,
  placeholder,
  className,
  disabled,
  onChange,
  hideTitle = false,
  rows,
}: Props<T>) => {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className="flex-1">
          <FieldLabel htmlFor={name} className={cn(hideTitle && "sr-only")}>
            {title}
          </FieldLabel>
          <Textarea
            {...field}
            id={name}
            aria-invalid={fieldState.invalid}
            placeholder={placeholder}
            disabled={disabled}
            rows={rows}
            className={className}
            value={field.value ?? ""}
            onChange={(e) => {
              field.onChange(e)
              onChange?.(e.target.value)
            }}
          />
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  )
}
