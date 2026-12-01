import {
  useEffect,
  useId,
  useState,
  type ComponentPropsWithRef,
  type CSSProperties,
} from 'react'
import { useTranslation } from '../i18n'
import styles from './ui.module.css'
export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg' | 'standard' | 'compact'
  pending?: boolean
  disabledReason?: string
  unstyled?: boolean
}
export function Button({
  variant = 'secondary',
  size = 'md',
  pending,
  disabled,
  disabledReason,
  unstyled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const { t } = useTranslation()
  const id = useId()
  const [showReason, setShowReason] = useState(false)
  const [position, setPosition] = useState<CSSProperties>({})
  const reason = pending
    ? t('disabledReasons.pending')
    : disabled
      ? disabledReason
      : undefined
  const descriptionId = `${id}-reason`
  const reveal = (element: HTMLElement) => {
    if (!reason) return
    const rect = element.getBoundingClientRect()
    const width = Math.min(320, window.innerWidth * 0.8)
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      ...(rect.bottom + 120 > window.innerHeight
        ? { bottom: window.innerHeight - rect.top }
        : { top: rect.bottom }),
    })
    setShowReason(true)
  }
  useEffect(() => {
    if (!showReason) return
    const hide = () => setShowReason(false)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [showReason])
  const button = (
    <button
      {...props}
      id={props.id ?? id}
      type={type}
      disabled={disabled || pending}
      aria-describedby={
        [props['aria-describedby'], reason ? descriptionId : undefined]
          .filter(Boolean)
          .join(' ') || undefined
      }
      aria-busy={pending || undefined}
      className={`${unstyled ? '' : styles.button} ${className}`}
      data-variant={variant}
      data-size={size === 'compact' ? 'sm' : size === 'standard' ? 'md' : size}
    >
      {pending && <span className={styles.spinner} aria-hidden="true" />}
      {children}
    </button>
  )
  return (
    <span
      className={reason ? styles.disabledAction : styles.action}
      tabIndex={reason ? 0 : undefined}
      role={reason ? 'group' : undefined}
      aria-labelledby={reason ? (props.id ?? id) : undefined}
      aria-describedby={reason ? descriptionId : undefined}
      onFocus={(event) => reveal(event.currentTarget)}
      onBlur={() => setShowReason(false)}
      onMouseEnter={(event) => reveal(event.currentTarget)}
      onMouseLeave={() => setShowReason(false)}
      onKeyDown={(event) => {
        if (reason && showReason && event.key === 'Escape') {
          event.stopPropagation()
          setShowReason(false)
        }
      }}
    >
      {button}
      <span
        id={descriptionId}
        role={reason && showReason ? 'tooltip' : undefined}
        hidden={!reason || !showReason}
        className={styles.disabledReason}
        style={position}
      >
        {reason}
      </span>
    </span>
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
