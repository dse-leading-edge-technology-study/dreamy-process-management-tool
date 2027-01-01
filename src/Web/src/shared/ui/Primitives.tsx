import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Inbox, MoreHorizontal } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Button } from './Button'
import { PageTitle } from './ListPageHeader'
import {
  ProjectHeaderActionsContext,
  useInlinePageTitle,
} from './projectHeaderContext'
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
  browserTitle?: string
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}
export function PageHeader({
  title,
  browserTitle,
  subtitle,
  actions,
  children,
}: PageHeaderProps) {
  const projectActions = useContext(ProjectHeaderActionsContext)
  const inline = useInlinePageTitle()
  const heading = (
    <PageTitle title={title} browserTitle={browserTitle} subtitle={subtitle} />
  )
  if (!inline && !projectActions && !actions && !children) return heading
  return (
    <header
      className={`${styles.pageHeader} ${projectActions ? styles.projectPageHeader : ''}`}
    >
      <div className={styles.pageTitle}>
        {heading}
        {actions &&
          (projectActions ? (
            createPortal(
              <div className={styles.actions}>{actions}</div>,
              projectActions,
            )
          ) : (
            <div className={styles.actions}>{actions}</div>
          ))}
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
const MENU_MARGIN = 8
export function MoreMenu({
  children,
  label,
  triggerContent,
  triggerClassName,
}: {
  children: ReactNode
  triggerContent?: ReactNode
  triggerClassName?: string
  // Name the trigger after its row when several menus share a screen.
  label?: string
}) {
  const { t } = useTranslation('common')
  const name = label ?? t('moreActions')
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number }>()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const close = (restoreFocus: boolean) => {
    setOpen(false)
    setPosition(undefined)
    if (restoreFocus) trigger.current?.focus()
  }
  // The panel is portaled out of any overflow container and flipped/clamped to the viewport.
  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const size = panel.current.getBoundingClientRect()
    const below = anchor.bottom + 4
    const top =
      below + size.height > window.innerHeight - MENU_MARGIN
        ? Math.max(MENU_MARGIN, anchor.top - size.height - 4)
        : below
    const left = Math.min(
      Math.max(MENU_MARGIN, anchor.right - size.width),
      Math.max(MENU_MARGIN, window.innerWidth - size.width - MENU_MARGIN),
    )
    setPosition({ top, left })
  }, [open])
  const positioned = position !== undefined
  // Focus only once the panel is visible, so Escape and keyboard handling reach it.
  useEffect(() => {
    if (!open || !positioned) return
    panel.current
      ?.querySelector<HTMLElement>(
        'button:not(:disabled), a[href], [tabindex="0"]',
      )
      ?.focus({ preventScroll: true })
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
    const dismiss = () => close(false)
    // Only scrolling an ancestor can move the anchor. A sibling timeline
    // can position itself after the user has already opened this menu.
    const onScroll = ({ target }: Event) => {
      if (!(target instanceof Node) || target.contains(trigger.current))
        dismiss()
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={triggerClassName ?? styles.moreMenuTrigger}
        aria-label={name}
        title={name}
        aria-expanded={open}
        onClick={() => (open ? close(true) : setOpen(true))}
      >
        {triggerContent ?? <MoreHorizontal size={16} aria-hidden="true" />}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            role="group"
            aria-label={name}
            className={styles.moreMenuPanel}
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              visibility: position ? 'visible' : 'hidden',
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                close(true)
              } else if (['Tab', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
                const items = Array.from(
                  event.currentTarget.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), a[href], [tabindex="0"]',
                  ),
                )
                const index = items.indexOf(
                  document.activeElement as HTMLElement,
                )
                const previous =
                  event.key === 'ArrowUp' ||
                  (event.key === 'Tab' && event.shiftKey)
                const next = index + (previous ? -1 : 1)
                if (event.key === 'Tab') {
                  if (!items[next]) close(true)
                } else {
                  event.preventDefault()
                  items.at(next === items.length ? 0 : next)?.focus()
                }
              }
            }}
            // Focus returns to the stable trigger before any dialog opened by an item records its opener.
            onClick={() => close(true)}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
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
