"use client"

import { Controller, Control, FieldValues, Path } from "react-hook-form"
import { cn } from "cn"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@workspace/ui/components/combobox"

export interface ComboboxOption {
  label: string
  value: string
}

interface Props<T extends FieldValues> {
  name: Path<T>
  control: Control<T>
  options: ComboboxOption[]
  title?: string
  placeholder?: string
  emptyMessage?: string
  className?: string
  disabled?: boolean
  onChange?: (value: string) => void
  hideTitle?: boolean
  showClear?: boolean
}

export const ComboboxController = <T extends FieldValues>({
  name,
  control,
  options,
  title,
  placeholder,
  emptyMessage = "No results found.",
  className,
  disabled,
  onChange,
  hideTitle = false,
  showClear = false,
}: Props<T>) => {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => {
        const selectedOption =
          options.find((option) => option.value === field.value) ?? null

        return (
          <Field data-invalid={fieldState.invalid} className="flex-1">
            <FieldLabel htmlFor={name} className={cn(hideTitle && "sr-only")}>
              {title}
            </FieldLabel>
            <Combobox
              items={options}
              name={field.name}
              value={selectedOption}
              itemToStringLabel={(option: ComboboxOption) => option.label}
              itemToStringValue={(option: ComboboxOption) => option.value}
              onValueChange={(option) => {
                const nextValue = option?.value ?? ""
                field.onChange(nextValue)
                onChange?.(nextValue)
              }}
              disabled={disabled}
            >
              <ComboboxInput
                id={name}
                placeholder={placeholder}
                aria-invalid={fieldState.invalid}
                disabled={disabled}
                showClear={showClear}
                onBlur={field.onBlur}
                className={cn("w-full", className)}
              />
              <ComboboxContent>
                <ComboboxEmpty>{emptyMessage}</ComboboxEmpty>
                <ComboboxList>
                  {(option: ComboboxOption) => (
                    <ComboboxItem key={option.value} value={option}>
                      {option.label}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )
      }}
    />
  )
}
