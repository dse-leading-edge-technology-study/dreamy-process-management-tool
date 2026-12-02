import {
  useContext,
  useId,
  useState,
  type ComponentPropsWithRef,
  type Ref,
} from 'react'
import { useTranslation } from '../i18n'
import { formatPreferenceDate, parsePreferenceDate } from '../lib/dateOnly'
import { DateFormatContext } from './dateFormatContext'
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
function assignRef<T>(ref: Ref<T> | undefined, node: T | null) {
  if (typeof ref === 'function') ref(node)
  else if (ref) ref.current = node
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
  const { t } = useTranslation('common')
  const dateFormat = useContext(DateFormatContext)
  const [draft, setDraft] = useState<{ text: string; value: string } | null>(
    null,
  )
  const isDate = props.type === 'date'
  const { min, max, ref, ...rest } = props
  // A draft only survives while the controlled value is the one it produced.
  if (draft && draft.value !== value) setDraft(null)
  let shown = value
  let message: string | undefined
  if (isDate) {
    if (draft) shown = draft.text
    else if (value) {
      try {
        shown = formatPreferenceDate(value, dateFormat)
      } catch {
        shown = value
      }
    }
    const display = (date: string) => {
      try {
        return formatPreferenceDate(date, dateFormat)
      } catch {
        return date
      }
    }
    if (shown.trim() && !parsePreferenceDate(shown, dateFormat))
      message = t('dateInvalid', { format: dateFormat })
    else if (value && typeof min === 'string' && min && value < min)
      message = t('dateBeforeMin', { date: display(min) })
    else if (value && typeof max === 'string' && max && value > max)
      message = t('dateAfterMax', { date: display(max) })
  }
  const shownError = error ?? message
  const inputProps = isDate
    ? { ...rest, type: 'text', placeholder: dateFormat }
    : { ...rest, min, max }
  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>
        {label}
        {props.required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        {...inputProps}
        ref={(node) => {
          node?.setCustomValidity(message ?? '')
          assignRef(ref, node)
        }}
        id={inputId}
        className={`${styles.input} ${className}`}
        value={shown}
        onChange={(event) => {
          if (!isDate) return onChange(event.target.value)
          const next = parsePreferenceDate(event.target.value, dateFormat) ?? ''
          setDraft({ text: event.target.value, value: next })
          onChange(next)
        }}
        aria-invalid={!!shownError}
        aria-describedby={
          shownError ? `${inputId}-error` : props['aria-describedby']
        }
      />
      {shownError && (
        <span id={`${inputId}-error`} className={styles.error}>
          {shownError}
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
