import type { ComponentPropsWithRef } from 'react'
import styles from './ui.module.css'
export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg' | 'standard' | 'compact'
  pending?: boolean
}
export function Button({
  variant = 'secondary',
  size = 'md',
  pending,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={`${styles.button} ${className}`}
      data-variant={variant}
      data-size={size === 'compact' ? 'sm' : size === 'standard' ? 'md' : size}
    >
      {pending && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  )
}
export interface IconButtonProps extends ButtonProps {
  label: string
}
export function IconButton({ label, children, ...props }: IconButtonProps) {
  return (
    <Button {...props} aria-label={label} title={label}>
      {children}
    </Button>
  )
}
