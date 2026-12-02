import { useId, type ComponentPropsWithRef } from 'react'
import {
  Select,
  Label,
  Button,
  SelectValue,
  Popover,
  ListBox,
  ListBoxItem,
  FieldError,
  Text,
  ComboBox,
  Input,
} from 'react-aria-components'
import { ChevronDown } from 'lucide-react'
import styles from './ui.module.css'

export interface FieldProps extends Omit<
  ComponentPropsWithRef<'input'>,
  'value' | 'onChange' | 'size'
> {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
}
export function Field({
  label,
  value,
  onChange,
  error,
  id,
  className = '',
  ...props
}: FieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>
        {label}
        {props.required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        {...props}
        id={inputId}
        className={`${styles.input} ${className}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={
          error ? `${inputId}-error` : props['aria-describedby']
        }
      />
      {error && (
        <span id={`${inputId}-error`} className={styles.error}>
          {error}
        </span>
      )}
    </div>
  )
}
export interface TextAreaFieldProps extends Omit<
  ComponentPropsWithRef<'textarea'>,
  'value' | 'onChange'
> {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
}
export function TextAreaField({
  label,
  value,
  onChange,
  error,
  id,
  className = '',
  ...props
}: TextAreaFieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>
        {label}
        {props.required && <span aria-hidden="true"> *</span>}
      </label>
      <textarea
        {...props}
        id={inputId}
        className={`${styles.input} ${className}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={
          error ? `${inputId}-error` : props['aria-describedby']
        }
      />
      {error && (
        <span id={`${inputId}-error`} className={styles.error}>
          {error}
        </span>
      )}
    </div>
  )
}
export interface SelectFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string; disabled?: boolean }[]
  name?: string
  error?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  className?: string
  id?: string
  native?: boolean
}
export function SelectField({
  label,
  value,
  onChange,
  options,
  name,
  error,
  required,
  disabled,
  placeholder,
  className = '',
  id,
  native,
}: SelectFieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  if (native)
    return (
      <div className={`${styles.field} ${className}`}>
        <label htmlFor={inputId}>
          {label}
          {required && <span aria-hidden="true"> *</span>}
        </label>
        <select
          id={inputId}
          name={name}
          className={styles.input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required={required}
          disabled={disabled}
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))}
        </select>
        {error && (
          <span id={`${inputId}-error`} className={styles.error}>
            {error}
          </span>
        )}
      </div>
    )
  return (
    <Select
      id={id}
      className={`${styles.field} ${className}`}
      name={name}
      selectedKey={value || null}
      onSelectionChange={(key) => onChange(String(key))}
      isRequired={required}
      isDisabled={disabled}
      isInvalid={!!error}
      disabledKeys={options
        .filter((option) => option.disabled)
        .map((option) => option.value)}
      placeholder={placeholder}
    >
      <Label>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      <Button className={styles.selectButton}>
        <SelectValue />
        <ChevronDown size={16} aria-hidden="true" />
      </Button>
      {error && (
        <Text slot="description" className={styles.error}>
          {error}
        </Text>
      )}
      <FieldError />
      <Popover className={styles.popover}>
        <ListBox
          className={styles.listbox}
          disabledKeys={options
            .filter((option) => option.disabled)
            .map((option) => option.value)}
        >
          {options.map((option) => (
            <ListBoxItem
              id={option.value}
              key={option.value}
              textValue={option.label}
              className={styles.option}
            >
              {option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  )
}
export interface ComboBoxFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  placeholder?: string
  className?: string
}
export function ComboBoxField({
  label,
  value,
  onChange,
  options,
  placeholder,
  className = '',
}: ComboBoxFieldProps) {
  return (
    <ComboBox
      className={`${styles.field} ${className}`}
      selectedKey={value || null}
      onSelectionChange={(key) => onChange(key === null ? '' : String(key))}
      menuTrigger="focus"
    >
      <Label>{label}</Label>
      <Input className={styles.input} placeholder={placeholder} />
      <Popover className={styles.popover}>
        <ListBox className={styles.listbox}>
          {options.map((option) => (
            <ListBoxItem
              id={option.value}
              key={option.value}
              textValue={option.label}
              className={styles.option}
            >
              {option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </ComboBox>
  )
}
export interface CheckboxFieldProps extends Omit<
  ComponentPropsWithRef<'input'>,
  'checked' | 'onChange' | 'type'
> {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}
export function CheckboxField({
  label,
  checked,
  onChange,
  className = '',
  ...props
}: CheckboxFieldProps) {
  return (
    <label className={`${styles.checkbox} ${className}`}>
      <input
        {...props}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  )
}
