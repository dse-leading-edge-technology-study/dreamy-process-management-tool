import type { ComponentPropsWithRef, HTMLAttributes } from 'react'
import { Check } from 'lucide-react'
import styles from './ui.module.css'

export function TabList({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="tablist"
      {...props}
      className={`${styles.tabList} ${className}`}
    />
  )
}

export interface TabProps extends ComponentPropsWithRef<'button'> {
  selected: boolean
}
export function Tab({ selected, className = '', ...props }: TabProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      {...props}
      className={`${styles.tab} ${className}`}
    />
  )
}

export interface SegmentedControlProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  className?: string
}
/** Toggle buttons for filters and view modes; visually distinct from tabs. */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`${styles.segmented} ${className}`}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={styles.segment}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.value === value && (
            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
          )}
          {option.label}
        </button>
      ))}
    </div>
  )
}
