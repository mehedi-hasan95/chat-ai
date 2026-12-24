"use client"

import { Controller, Control, FieldValues, Path } from "react-hook-form"
import { cn } from "cn"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"

export interface SelectOption {
  label: React.ReactNode
  value: string
  disabled?: boolean
}

interface Props<T extends FieldValues> {
  name: Path<T>
  control: Control<T>
  options: SelectOption[]
  title?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  onChange?: (value: string) => void
  hideTitle?: boolean
}

export const SelectController = <T extends FieldValues>({
  name,
  control,
  options,
  title,
  placeholder,
  className,
  disabled,
  onChange,
  hideTitle = false,
}: Props<T>) => {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const hasEmptyOption = options.some((option) => option.value === "")
        const value =
          field.value === "" && !hasEmptyOption ? null : (field.value ?? null)

        return (
          <Field data-invalid={fieldState.invalid} className="flex-1">
            <FieldLabel htmlFor={name} className={cn(hideTitle && "sr-only")}>
              {title}
            </FieldLabel>
            <Select
              items={options}
              name={field.name}
              value={value}
              onValueChange={(value) => {
                const nextValue = value ?? ""
                field.onChange(nextValue)
                onChange?.(nextValue)
              }}
              onOpenChange={(open) => {
                if (!open) field.onBlur()
              }}
              disabled={disabled}
            >
              <SelectTrigger
                id={name}
                aria-invalid={fieldState.invalid}
                className={cn("w-full", className)}
              >
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {options.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )
      }}
    />
  )
}
