"use client"

import { Controller, Control, FieldValues, Path } from "react-hook-form"
import { cn } from "cn"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Switch } from "@workspace/ui/components/switch"

interface Props<T extends FieldValues> {
  name: Path<T>
  control: Control<T>
  title?: string
  description?: string
  className?: string
  disabled?: boolean
  onChange?: (checked: boolean) => void
  hideTitle?: boolean
}

export const SwitchController = <T extends FieldValues>({
  name,
  control,
  title,
  description,
  className,
  disabled,
  onChange,
  hideTitle = false,
}: Props<T>) => {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Field
          data-invalid={fieldState.invalid}
          className={cn("flex-1", className)}
        >
          <Field orientation="horizontal" className="items-center">
            <FieldContent>
              <FieldLabel htmlFor={name} className={cn(hideTitle && "sr-only")}>
                {title}
              </FieldLabel>
              {description && (
                <FieldDescription>{description}</FieldDescription>
              )}
            </FieldContent>
            <Switch
              id={name}
              name={field.name}
              checked={Boolean(field.value)}
              onCheckedChange={(checked) => {
                field.onChange(checked)
                onChange?.(checked)
              }}
              onBlur={field.onBlur}
              disabled={disabled}
              aria-invalid={fieldState.invalid}
            />
          </Field>
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  )
}
