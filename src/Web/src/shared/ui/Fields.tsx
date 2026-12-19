import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from 'react'
import { useTranslation } from '../i18n'
import {
  formatPreferenceDate,
  parsePreferenceDate,
  type DateFormat,
} from '../lib/dateOnly'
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
  /** Reports whether a date field holds non-empty text that is not a valid date. */
  onInvalidChange?: (invalid: boolean) => void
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
  onInvalidChange,
  id,
  className = '',
  ...props
}: FieldProps) {
  const generated = useId()
  const inputId = id ?? generated
  const { t } = useTranslation('common')
  const dateFormat = useContext(DateFormatContext)
  const [draft, setDraft] = useState<{
    text: string
    value: string
    format: DateFormat
  } | null>(null)
  const isDate = props.type === 'date'
  const { min, max, ref, ...rest } = props
  // A draft only survives while it was typed in the current format and the
  // controlled value is still the one it produced.
  if (draft && (draft.value !== value || draft.format !== dateFormat))
    setDraft(null)
  let shown = value
  let message: string | undefined
  let unparsable = false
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
    // Whitespace-only text counts as empty, except that a required field must
    // not pass native validation with it.
    if (
      (shown.trim() || (shown && props.required)) &&
      !parsePreferenceDate(shown, dateFormat)
    ) {
      unparsable = true
      message = t('dateInvalid', { format: dateFormat })
    } else if (value && typeof min === 'string' && min && value < min)
      message = t('dateBeforeMin', { date: display(min) })
    else if (value && typeof max === 'string' && max && value > max)
      message = t('dateAfterMax', { date: display(max) })
  }
  const reportInvalid = useRef(onInvalidChange)
  useEffect(() => {
    reportInvalid.current = onInvalidChange
  })
  useEffect(() => {
    reportInvalid.current?.(unparsable)
  }, [unparsable])
  useEffect(() => () => reportInvalid.current?.(false), [])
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
          const text = event.target.value
          const next = parsePreferenceDate(text, dateFormat) ?? ''
          // Report before emitting so form validation sees the new state.
          onInvalidChange?.(!!text.trim() && !next)
          setDraft({ text, value: next, format: dateFormat })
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
  options: readonly {
    value: string
    label: string
    disabled?: boolean
    icon?: ReactNode
  }[]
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
              {option.icon}
              {option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  )
}
export interface ComboBoxFieldProps {
  name?: string
  disabled?: boolean
  required?: boolean
  error?: string
  emptyLabel?: string
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly { value: string; label: string }[]
  placeholder?: string
  className?: string
}
export function ComboBoxField({
  name,
  disabled,
  required,
  error,
  emptyLabel,
  label,
  value,
  onChange,
  options,
  placeholder,
  className = '',
}: ComboBoxFieldProps) {
  return (
    <ComboBox
      name={name}
      isRequired={required}
      isDisabled={disabled}
      isInvalid={!!error}
      className={`${styles.field} ${className}`}
      selectedKey={value || null}
      onSelectionChange={(key) => {
        // With an explicit empty option, clearing the search text alone must
        // not change the saved selection.
        if (key !== null || !emptyLabel)
          onChange(key === null ? '' : String(key))
      }}
      menuTrigger="focus"
    >
      <Label>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      <div className={styles.comboInput}>
        <Input
          className={styles.input}
          placeholder={placeholder ?? (value ? undefined : emptyLabel)}
          title={options.find((item) => item.value === value)?.label}
          onFocus={
            emptyLabel ? (event) => event.currentTarget.select() : undefined
          }
        />
        {emptyLabel && (
          <Button className={styles.comboToggle}>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
      {error && (
        <Text slot="description" className={styles.error}>
          {error}
        </Text>
      )}
      <Popover className={`${styles.popover} ${styles.comboPopover}`}>
        <ListBox className={styles.listbox}>
          {emptyLabel && (
            <ListBoxItem id="" textValue={emptyLabel} className={styles.option}>
              {emptyLabel}
            </ListBoxItem>
          )}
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
