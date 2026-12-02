import type { HTMLAttributes, ReactNode } from 'react'
import { AlertCircle, Inbox, MoreHorizontal } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Button } from './Button'
import styles from './ui.module.css'
export function Toolbar({
  children,
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={`${styles.toolbar} ${className}`}>
      {children}
    </div>
  )
}
export interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}
export function PageHeader({
  title,
  subtitle,
  actions,
  children,
}: PageHeaderProps) {
  return (
    <header className={styles.pageHeader}>
      <div className={styles.pageTitle}>
        <div>
          <h1>{title}</h1>
          {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
    </header>
  )
}
export interface StatusBadgeProps {
  status: string
  label?: string
}
export function StatusBadge({ status, label }: StatusBadgeProps) {
  const { t } = useTranslation('common')
  const tone = /error|failed|rejected|deleted/.test(status)
    ? 'danger'
    : /warning|pending/.test(status)
      ? 'warning'
      : /success|completed|approved/.test(status)
        ? 'success'
        : 'info'
  return (
    <span className={styles.badge} data-tone={tone}>
      <span aria-hidden="true" className={styles.dot} />
      {label ?? t(`statuses.${status}`, { defaultValue: status })}
    </span>
  )
}
export interface StateProps {
  title?: string
  description?: ReactNode
  action?: ReactNode
}
export function EmptyState({ title, description, action }: StateProps) {
  const { t } = useTranslation('common')
  return (
    <div className={styles.state} role="status">
      <Inbox size={28} aria-hidden="true" />
      <h2>{title ?? t('empty')}</h2>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}
export function ErrorState({
  title,
  description,
  action,
  onRetry,
}: StateProps & { onRetry?: () => void }) {
  const { t } = useTranslation('common')
  return (
    <div className={styles.state} role="alert">
      <AlertCircle size={28} aria-hidden="true" />
      <h2>{title ?? t('error')}</h2>
      {description && <p>{description}</p>}
      {action}
      {onRetry && <Button onClick={onRetry}>{t('retry')}</Button>}
    </div>
  )
}
export function MoreMenu({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common')
  return (
    <details
      className={styles.moreMenu}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
        }
      }}
    >
      <summary aria-label={t('moreActions')} title={t('moreActions')}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </summary>
      <div className={styles.moreMenuPanel}>{children}</div>
    </details>
  )
}
export interface CardProps {
  children: ReactNode
  title?: ReactNode
  actions?: ReactNode
  className?: string
}
export function Card({ title, actions, children, className = '' }: CardProps) {
  return (
    <section className={`${styles.card} ${className}`}>
      {(title || actions) && (
        <header className={styles.cardHeader}>
          {title && <h2>{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
