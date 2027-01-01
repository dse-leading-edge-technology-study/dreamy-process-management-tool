import {
  useContext,
  useLayoutEffect,
  useRef,
  type FormEventHandler,
  type HTMLAttributes,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from '../i18n'
import { Button, IconButton } from './Button'
import {
  AppHeaderTitleContext,
  ProjectHeaderActionsContext,
  ProjectNameContext,
  useInlinePageTitle,
} from './projectHeaderContext'
import styles from './ui.module.css'

export function PageTitle({
  title,
  browserTitle = title,
  subtitle,
}: {
  title: string
  browserTitle?: string
  subtitle?: ReactNode
}) {
  const projectActions = useContext(ProjectHeaderActionsContext)
  const appTitle = useContext(AppHeaderTitleContext)
  const projectName = useContext(ProjectNameContext)
  useLayoutEffect(() => {
    const previous = document.title
    const label = projectName
      ? `${browserTitle} - ${projectName}`
      : browserTitle
    document.title = `${label} | Process Workspace`
    return () => {
      document.title = previous
    }
  }, [browserTitle, projectName])
  if (projectActions) return <h1 className={styles.visuallyHidden}>{title}</h1>
  if (appTitle)
    return createPortal(
      <div className={styles.appTitle}>
        <h1>{title}</h1>
        {subtitle && <div className={styles.appSubtitle}>{subtitle}</div>}
      </div>,
      appTitle,
    )
  return (
    <div>
      <h1>{title}</h1>
      {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
    </div>
  )
}

export interface FilterBarProps extends HTMLAttributes<HTMLDivElement> {
  /** Shows the clear button only while at least one condition is set. */
  active?: boolean
  onClear?: () => void
}
export function FilterBar({
  active = false,
  onClear,
  children,
  className = '',
  ...props
}: FilterBarProps) {
  const { t } = useTranslation('common')
  const bar = useRef<HTMLDivElement>(null)
  return (
    <div {...props} ref={bar} className={`${styles.filterBar} ${className}`}>
      {children}
      {active && onClear && (
        <Button
          variant="ghost"
          className={styles.clearFilters}
          onClick={() => {
            // The button disappears after clearing, so keep focus in the bar.
            bar.current
              ?.querySelector<HTMLElement>(
                'input:not(:disabled), select:not(:disabled), button:not(:disabled)',
              )
              ?.focus()
            onClear()
          }}
        >
          {t('clearFilters')}
        </Button>
      )}
    </div>
  )
}

export interface ListPageHeaderProps {
  title: string
  browserTitle?: string
  subtitle?: ReactNode
  /** Search conditions, usually a FilterBar. */
  filters?: ReactNode
  /** Secondary (white) actions placed left of the primary action. */
  actions?: ReactNode
  /** The single blue action at the top right. */
  primaryAction?: ReactNode
  onRefresh?: () => void
  /** Counts shown at the top right of the table. */
  summary?: ReactNode
  onSubmit?: FormEventHandler<HTMLFormElement>
  /** Extra rows such as advanced conditions or column settings. */
  children?: ReactNode
  className?: string
}
export function ListPageHeader({
  title,
  browserTitle,
  subtitle,
  filters,
  actions,
  primaryAction,
  onRefresh,
  summary,
  onSubmit,
  children,
  className = '',
}: ListPageHeaderProps) {
  const { t } = useTranslation('common')
  const projectActions = useContext(ProjectHeaderActionsContext)
  const inline = useInlinePageTitle()
  const inlinePrimary = projectActions ? null : primaryAction
  const actionGroup = (summary || onRefresh || actions || inlinePrimary) && (
    <div className={styles.listActions}>
      {summary && (
        <span className={styles.listSummary} aria-live="polite">
          {summary}
        </span>
      )}
      {onRefresh && (
        // Kept static while refetching: DOM changes outside an open dialog
        // disturb its focus restoration after a decision.
        <IconButton label={t('refresh')} onClick={onRefresh}>
          <RefreshCw size={16} aria-hidden="true" />
        </IconButton>
      )}
      {actions}
      {inlinePrimary}
    </div>
  )
  const heading = (
    <PageTitle title={title} browserTitle={browserTitle} subtitle={subtitle} />
  )
  const rows = inline ? (
    <>
      <div className={styles.listHeaderRow}>
        {heading}
        {actionGroup}
      </div>
      {filters && <div className={styles.listHeaderRow}>{filters}</div>}
    </>
  ) : (
    <>
      {heading}
      {(filters || actionGroup) && (
        <div className={styles.listHeaderRow}>
          {filters}
          {actionGroup}
        </div>
      )}
    </>
  )
  return (
    <header
      className={`${styles.pageHeader} ${styles.listPageHeader} ${projectActions ? styles.projectPageHeader : ''} ${className}`}
    >
      {onSubmit ? (
        <form className={styles.listHeaderBody} onSubmit={onSubmit}>
          {rows}
          {children}
        </form>
      ) : (
        <>
          {rows}
          {children}
        </>
      )}
      {projectActions &&
        primaryAction &&
        createPortal(
          <div className={styles.actions}>{primaryAction}</div>,
          projectActions,
        )}
    </header>
  )
}
