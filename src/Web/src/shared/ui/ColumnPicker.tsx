import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Columns3 } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Button } from './Button'
import styles from './ui.module.css'

export interface ColumnPickerOption {
  id: string
  label: string
  // Required columns stay checked and cannot be toggled.
  required?: boolean
}
export interface ColumnPickerAction {
  label: string
  onSelect: () => void
}
export interface ColumnPickerProps {
  options: ColumnPickerOption[]
  // Shown optional column ids, in display order.
  value: string[]
  onChange: (value: string[]) => void
  // Column ids restored by "Reset to default".
  defaultValue: string[]
  label?: string
  // Show only the icon on the trigger (the label stays as its accessible name).
  compact?: boolean
  disabled?: boolean
  // Why the columns cannot be changed while disabled, shown above the columns.
  disabledReason?: string
  // Earlier choices are still being saved. Choices stay available (the caller
  // queues them); the state is announced outside the menu so neither the
  // items nor the announcement of the item just toggled are affected.
  saving?: boolean
  // Extra commands below the reset item, e.g. opening column order and width settings.
  actions?: ColumnPickerAction[]
}

const MENU_MARGIN = 8
const itemSelector = '[role^="menuitem"]'

export function ColumnPicker({
  options,
  value,
  onChange,
  defaultValue,
  label,
  compact,
  disabled,
  disabledReason,
  saving,
  actions = [],
}: ColumnPickerProps) {
  const { t } = useTranslation('common')
  const name = label ?? t('columns')
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const [initialFocus, setInitialFocus] = useState<'first' | 'last'>('first')
  const [position, setPosition] = useState<{ top: number; left: number }>()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const items = () =>
    Array.from(panel.current?.querySelectorAll<HTMLElement>(itemSelector) ?? [])
  const close = (restoreFocus: boolean) => {
    setOpen(false)
    setPosition(undefined)
    if (restoreFocus) trigger.current?.focus()
  }
  const show = (focus: 'first' | 'last') => {
    setInitialFocus(focus)
    setOpen(true)
  }
  // The menu is portaled out of clipping containers (such as the Gantt label pane)
  // and flipped/clamped to the viewport.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      if (!trigger.current || !panel.current) return
      const anchor = trigger.current.getBoundingClientRect()
      const size = panel.current.getBoundingClientRect()
      const below = anchor.bottom + 4
      const top =
        below + size.height > window.innerHeight - MENU_MARGIN
          ? Math.max(MENU_MARGIN, anchor.top - size.height - 4)
          : below
      const left = Math.min(
        Math.max(MENU_MARGIN, anchor.left),
        Math.max(MENU_MARGIN, window.innerWidth - size.width - MENU_MARGIN),
      )
      setPosition((current) =>
        current?.top === top && current.left === left ? current : { top, left },
      )
    }
    place()
    // Keep the menu inside the viewport when its content changes size.
    const observer = new ResizeObserver(place)
    if (panel.current) observer.observe(panel.current)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])
  const positioned = position !== undefined
  useEffect(() => {
    if (!open || !positioned) return
    const all = items()
    ;(initialFocus === 'last' ? all.at(-1) : all[0])?.focus({
      preventScroll: true,
    })
    // Focus only when the menu first becomes visible, not on every reposition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, positioned])
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      const target = event.target as Node
      if (
        !panel.current?.contains(target) &&
        !trigger.current?.contains(target)
      )
        close(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const all = items()
    const index = all.indexOf(document.activeElement as HTMLElement)
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % all.length
        : event.key === 'ArrowUp'
          ? (index - 1 + all.length) % all.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? all.length - 1
              : undefined
    if (next === undefined) return false
    event.preventDefault()
    all[next]?.focus()
    return true
  }
  const toggle = (option: ColumnPickerOption) => {
    if (option.required || disabled) return
    if (value.includes(option.id)) {
      onChange(value.filter((id) => id !== option.id))
      return
    }
    const optionIndex = options.findIndex(({ id }) => id === option.id)
    const insertAt = value.findIndex(
      (id) =>
        options.findIndex((candidate) => candidate.id === id) > optionIndex,
    )
    const next = [...value]
    next.splice(insertAt < 0 ? next.length : insertAt, 0, option.id)
    onChange(next)
  }
  const isDefault =
    value.length === defaultValue.length &&
    value.every((id, index) => id === defaultValue[index])
  // Reasons are visible text tied to the items with aria-describedby, so they
  // reach keyboard, touch and screen reader users (not only a hover title).
  const disabledId = `${menuId}-disabled`
  const requiredId = `${menuId}-required`
  const defaultId = `${menuId}-default`
  const reason = disabledReason ?? t('disabledReasons.pending')
  const describe = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(' ') || undefined
  return (
    <>
      <Button
        ref={trigger}
        className={compact ? styles.columnPickerCompact : undefined}
        size={compact ? 'compact' : undefined}
        variant={compact ? 'ghost' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={compact ? name : undefined}
        title={compact ? name : undefined}
        onClick={() => (open ? close(true) : show('first'))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            show(event.key === 'ArrowUp' ? 'last' : 'first')
          }
        }}
      >
        <Columns3 size={16} aria-hidden="true" />
        {!compact && name}
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
      {/* Kept outside the toolbar layout; only read by assistive technology. */}
      {createPortal(<SaveStatus saving={saving} hidden />, document.body)}
      {open &&
        createPortal(
          <div
            ref={panel}
            id={menuId}
            role="menu"
            aria-label={name}
            className={styles.columnPickerMenu}
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? 'visible' : 'hidden',
            }}
            onKeyDown={(event) => {
              if (moveFocus(event)) return
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                close(true)
              } else if (event.key === 'Tab') close(true)
            }}
          >
            {disabled && (
              <p className={styles.columnPickerNote} aria-hidden="true">
                {reason}
              </p>
            )}
            {/* Only the columns scroll; reset and extra commands stay visible. */}
            <div
              role="group"
              aria-label={name}
              className={styles.columnPickerOptions}
            >
              {options.map((option) => {
                const checked = option.required || value.includes(option.id)
                const unavailable = option.required || disabled
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="menuitemcheckbox"
                    tabIndex={-1}
                    aria-checked={checked}
                    aria-disabled={unavailable || undefined}
                    aria-describedby={describe(
                      option.required && requiredId,
                      disabled && disabledId,
                    )}
                    className={styles.columnPickerItem}
                    onClick={() => toggle(option)}
                  >
                    <span
                      className={styles.columnPickerCheck}
                      aria-hidden="true"
                    >
                      {checked && <Check size={12} />}
                    </span>
                    {option.label}
                    {option.required && (
                      <span
                        className={styles.columnPickerReason}
                        aria-hidden="true"
                      >
                        {t('requiredColumn')}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            <div role="separator" className={styles.columnPickerSeparator} />
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={isDefault || disabled || undefined}
              aria-describedby={describe(
                isDefault && defaultId,
                disabled && disabledId,
              )}
              className={styles.columnPickerItem}
              onClick={() => {
                if (!isDefault && !disabled) onChange([...defaultValue])
              }}
            >
              {t('resetColumns')}
              {isDefault && (
                <span className={styles.columnPickerReason} aria-hidden="true">
                  {t('columnsAtDefault')}
                </span>
              )}
            </button>
            {/* Shared descriptions referenced by aria-describedby. */}
            <span id={requiredId} hidden>
              {t('requiredColumn')}
            </span>
            <span id={defaultId} hidden>
              {t('columnsAtDefault')}
            </span>
            <span id={disabledId} hidden>
              {reason}
            </span>
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={styles.columnPickerItem}
                onClick={() => {
                  // Return focus to the trigger first so a dialog opened by the
                  // action records it as the opener.
                  close(true)
                  action.onSelect()
                }}
              >
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

/**
 * Announces that preferences are being saved (including saves waiting for an
 * earlier one) without moving anything: the live region is always present and
 * only its text changes. `hidden` keeps it for assistive technology only.
 */
export function SaveStatus({
  saving,
  hidden,
}: {
  saving?: boolean
  hidden?: boolean
}) {
  const { t } = useTranslation('common')
  return (
    <span
      role="status"
      className={hidden ? styles.visuallyHidden : styles.saveStatus}
    >
      {saving ? t('saving') : ''}
    </span>
  )
}
