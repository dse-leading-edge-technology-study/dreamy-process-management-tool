import {
  useContext,
  useEffect,
  useMemo,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react'
import { NavLink, Link, Outlet, useLocation, useParams } from 'react-router-dom'
import {
  AlertCircle,
  BriefcaseBusiness,
  ListChecks,
  LayoutDashboard,
  Bell,
  Files,
  CheckCheck,
  Settings2,
  Plug,
  Settings,
  PanelLeftClose,
  Menu,
  UserRound,
  Network,
  ChartColumn,
} from 'lucide-react'
import type { ProcessViewRef } from '../features/jobs/processView'
import { revealInline } from '../shared/ui/revealInline'
import { i18n, useTranslation } from '../shared/i18n'
import { useSession, usePreferences, useEntity } from '../shared/api'
import { useMediaQuery, useTheme } from '../shared/hooks'
import {
  Button,
  IconButton,
  tabClassName,
  tabListClassName,
  TruncatedText,
} from '../shared/ui'
import {
  AppHeaderTitleContext,
  ProjectHeaderActionsContext,
  ProjectNameContext,
} from '../shared/ui/projectHeaderContext'
import { AccountMenu } from './AccountMenu'
import { WorkspaceSearch } from './WorkspaceSearch'
import styles from './layout.module.css'
import {
  ProcessTabContext,
  type ProcessTab,
} from '../features/processes/tabMemory'

const navigation = [
  { to: '/projects', key: 'projects', icon: BriefcaseBusiness },
  { to: '/my-work', key: 'myWork', icon: ListChecks },
  { to: '/my-views', key: 'myViews', icon: LayoutDashboard },
  { to: '/alerts', key: 'alerts', icon: Bell },
  { to: '/jobs', key: 'jobs', icon: Files },
  { to: '/approvals', key: 'approvals', icon: CheckCheck },
  { to: '/resources', key: 'resources', icon: Network },
  { to: '/capacity', key: 'capacity', icon: ChartColumn },
  { to: '/admin', key: 'admin', icon: Settings2 },
  { to: '/admin/integrations', key: 'integrations', icon: Plug },
  { to: '/settings', key: 'settings', icon: Settings },
]
const menuButtonId = 'app-menu-button'
const sidebarId = 'app-sidebar'
const projectNavigation = [
  ['', 'overview'],
  ['/wbs', 'wbsPlanning'],
  ['/processes', 'processWorkspace'],
  ['/generation', 'generation'],
  ['/versions', 'versions'],
]
function ProjectNavigation({
  projectId,
  project,
  name,
  actionsRef,
}: {
  projectId: string
  project: ReturnType<typeof useEntity<'projects'>>
  name?: string
  actionsRef?: (element: HTMLDivElement | null) => void
}) {
  const { t } = useTranslation('common')
  const location = useLocation()
  const base = `/projects/${encodeURIComponent(projectId)}`
  const suffix = location.pathname.startsWith(`${base}/`)
    ? location.pathname.slice(base.length)
    : ''
  const tabs = useContext(ProcessTabContext)
  const processUrl =
    suffix === '/processes' || suffix === '/gantt'
      ? location.pathname + location.search
      : (tabs?.byProject.get(projectId)?.url ?? `${base}/processes`)
  const processPage = suffix === '/gantt' || suffix.startsWith('/processes')
  const currentKey =
    suffix === '/processes/new'
      ? 'processCreate'
      : suffix.startsWith('/processes/')
        ? 'processDetail'
        : processPage
          ? 'processWorkspace'
          : location.pathname === '/jobs'
            ? 'jobs'
            : (projectNavigation.find(([path]) => path === suffix)?.[1] ??
              'overview')
  const showTabs = location.pathname !== '/jobs'
  const errorId = useId()
  const listLink = useRef<HTMLAnchorElement>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const retryProjectId = useRef<string | null>(null)
  // A retry can unmount the button while the project is loading. Restore
  // keyboard position only if the user has not moved to another control.
  useLayoutEffect(() => {
    if (project.isFetching || !retryProjectId.current) return
    if (
      retryProjectId.current === projectId &&
      document.activeElement === document.body
    ) {
      const target = retry.current ?? listLink.current
      target?.focus({ preventScroll: true })
    }
    retryProjectId.current = null
  }, [project.isFetching, projectId])
  const links = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const strip = links.current
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!strip || !active) return
    // During keyboard navigation, resizing must preserve the focused link
    // even if the active page is at the other end of the strip.
    const reveal = () =>
      revealInline(
        strip,
        strip.querySelector<HTMLElement>('a:focus-visible') ?? active,
      )
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(strip)
    observer.observe(active)
    return () => observer.disconnect()
  }, [location.pathname, t])
  return (
    <div
      className={`${styles.projectNav} ${actionsRef ? styles.compactProjectNav : ''} ${showTabs ? '' : styles.breadcrumbOnly}`}
    >
      <nav className={styles.breadcrumb} aria-label={t('breadcrumb')}>
        <Link ref={listLink} to="/projects">
          {t('projects')}
        </Link>
        {!project.isError && (
          <>
            <span aria-hidden="true">›</span>
            <TruncatedText
              className={styles.projectName}
              text={name ?? t('loading')}
            />
          </>
        )}
        {!actionsRef && (
          <>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{t(currentKey)}</span>
          </>
        )}
      </nav>
      {project.isError && (
        <div className={styles.projectError} role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <strong id={errorId}>{t('projectNameError')}</strong>
          <Button
            ref={retry}
            aria-describedby={errorId}
            pending={project.isFetching}
            onClick={() => {
              retryProjectId.current = projectId
              void project.refetch()
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {showTabs && (
        <span className={styles.projectDivider} aria-hidden="true" />
      )}
      {showTabs && (
        <nav
          ref={links}
          onFocus={({ currentTarget, target }) => {
            if (target.matches(':focus-visible'))
              revealInline(currentTarget, target)
          }}
          onBlur={({ currentTarget, relatedTarget }) => {
            if (currentTarget.contains(relatedTarget)) return
            const active = currentTarget.querySelector<HTMLElement>(
              '[aria-current="page"]',
            )
            if (active) revealInline(currentTarget, active)
          }}
          className={`${tabListClassName} ${styles.projectLinks}`}
          aria-label={t('projectNavigation')}
        >
          {projectNavigation.map(([path, key]) => (
            <NavLink
              key={key}
              to={key === 'processWorkspace' ? processUrl : `${base}${path}`}
              end={path === ''}
              className={tabClassName}
            >
              {t(key)}
            </NavLink>
          ))}
        </nav>
      )}
      {actionsRef && <div className={styles.projectActions} ref={actionsRef} />}
    </div>
  )
}
export interface AppLayoutProps {
  userLabel?: string
  projectName?: string
  userPhotoUrl?: string | null
  userInitials?: string
}
export function AppLayout({
  userLabel,
  projectName,
  userPhotoUrl,
  userInitials,
}: AppLayoutProps) {
  const { t } = useTranslation('common')
  const session = useSession()
  const processTabs = useMemo(
    () => ({
      userId: session.data?.user?.id,
      byProject: new Map<string, ProcessTab>(),
    }),
    [session.data?.user?.id],
  )
  const preferences = usePreferences()
  const { setTheme } = useTheme()
  const preferredTheme = preferences.data?.theme
  const preferredLocale = preferences.data?.locale
  const preferredDensity = preferences.data?.density ?? 'compact'
  useEffect(() => {
    if (preferredTheme) setTheme(preferredTheme)
  }, [preferredTheme, setTheme])
  useEffect(() => {
    if (preferredLocale && i18n.resolvedLanguage !== preferredLocale)
      void i18n.changeLanguage(preferredLocale)
  }, [preferredLocale])
  useEffect(() => {
    document.documentElement.dataset.density = preferredDensity
  }, [preferredDensity])
  const accountLabel =
    (userLabel ?? session.data?.user?.name)?.trim() || undefined
  const initials =
    (userInitials ?? session.data?.user?.initials)?.trim() ||
    accountLabel?.slice(0, 1).toUpperCase()
  const photoUrl =
    userPhotoUrl === undefined ? session.data?.user?.photoUrl : userPhotoUrl
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null)
  const params = useParams()
  const location = useLocation()
  const projectId =
    params.id ??
    params.projectId ??
    (location.pathname === '/jobs'
      ? new URLSearchParams(location.search).get('projectId')
      : null)
  const project = useEntity('projects', projectId ?? undefined)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const name =
    !projectId || project.isError
      ? undefined
      : (projectName ?? (project.data?.names[locale] || project.data?.names.ja))
  const processView: ProcessViewRef = useRef(null)
  useLayoutEffect(() => {
    const previous = processView.current
    if (
      previous &&
      previous.source !== location.key &&
      (location.pathname !== '/jobs' ||
        previous.filters.projectId !== projectId)
    )
      processView.current = null
  }, [location.key, location.pathname, projectId])
  const [collapsed, setCollapsed] = useState(false)
  // Below 1280px the menu stays an icon rail and opens over the content.
  const tablet = useMediaQuery('(max-width: 1279px)')
  const [overlayOpen, setOverlayOpen] = useState(false)
  const [overlayContext, setOverlayContext] = useState({
    tablet,
    pathname: location.pathname,
  })
  if (
    overlayContext.tablet !== tablet ||
    overlayContext.pathname !== location.pathname
  ) {
    setOverlayContext({ tablet, pathname: location.pathname })
    setOverlayOpen(false)
  }
  const menuOpen = tablet ? overlayOpen : !collapsed
  const closeOverlayOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !overlayOpen) return
    event.preventDefault()
    setOverlayOpen(false)
    document.getElementById(menuButtonId)?.focus()
  }
  const closeOverlayOnFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget
    if (
      next instanceof Node &&
      (event.currentTarget.contains(next) ||
        document.getElementById(menuButtonId)?.contains(next))
    )
      return
    setOverlayOpen(false)
  }
  const [projectActions, setProjectActions] = useState<HTMLDivElement | null>(
    null,
  )
  const [titleSlot, setTitleSlot] = useState<HTMLDivElement | null>(null)
  const titleInHeader = !projectId || location.pathname === '/jobs'
  const compactProjectHeader =
    Boolean(projectId) &&
    location.pathname !== '/jobs' &&
    !/\/processes\/[^/]+/.test(location.pathname)
  const shell = (
    <div
      className={styles.shell}
      data-collapsed={!tablet && collapsed}
      data-overlay={tablet && overlayOpen}
    >
      <a href="#main-content" className={styles.skip}>
        {t('skip')}
      </a>
      <header className={styles.header}>
        <div className={styles.brand}>
          <IconButton
            variant="ghost"
            id={menuButtonId}
            label={t('menu')}
            aria-expanded={menuOpen}
            aria-controls={sidebarId}
            onKeyDown={(event) => {
              if (overlayOpen && event.key === 'Tab' && event.shiftKey)
                setOverlayOpen(false)
              else closeOverlayOnEscape(event)
            }}
            onClick={() =>
              tablet ? setOverlayOpen(!overlayOpen) : setCollapsed(!collapsed)
            }
          >
            {menuOpen ? <PanelLeftClose size={18} /> : <Menu size={18} />}
          </IconButton>
          <span className={styles.brandMark} aria-hidden="true">
            P
          </span>
          <span>Process Workspace</span>
        </div>
        <div className={styles.pageTitle} ref={setTitleSlot} />
        {session.data?.user && (
          <WorkspaceSearch
            key={session.data.user.id}
            user={session.data.user}
          />
        )}
        <AccountMenu
          user={session.data?.user}
          label={accountLabel ?? t('account')}
        >
          <span
            className={styles.avatar}
            role="img"
            aria-label={accountLabel ?? t('account')}
          >
            {photoUrl && photoUrl !== failedPhotoUrl ? (
              <img
                src={photoUrl}
                alt=""
                onError={() => setFailedPhotoUrl(photoUrl)}
              />
            ) : (
              initials || <UserRound size={18} aria-hidden="true" />
            )}
          </span>
          <span className={styles.accountName}>
            {accountLabel ?? t('account')}
          </span>
        </AccountMenu>
      </header>
      <aside
        id={sidebarId}
        className={styles.sidebar}
        aria-label={t('navigation')}
        onKeyDown={closeOverlayOnEscape}
        onBlur={tablet && overlayOpen ? closeOverlayOnFocusOut : undefined}
      >
        <nav>
          {navigation.map(({ to, key, icon: Icon }) => (
            <NavLink
              key={to}
              to={
                key === 'jobs' && projectId
                  ? `/jobs?projectId=${encodeURIComponent(projectId)}`
                  : to
              }
              aria-label={t(key)}
              title={t(key)}
              end={to === '/admin'}
              onClick={() => setOverlayOpen(false)}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.active : ''}`
              }
            >
              <Icon size={17} aria-hidden="true" />
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      {tablet && overlayOpen && (
        <div
          className={styles.backdrop}
          aria-hidden="true"
          onClick={() => setOverlayOpen(false)}
        />
      )}
      <div className={styles.workspace}>
        {projectId && (
          <ProjectNavigation
            projectId={projectId}
            project={project}
            name={name}
            actionsRef={compactProjectHeader ? setProjectActions : undefined}
          />
        )}
        <main id="main-content" className={styles.main} tabIndex={-1}>
          <AppHeaderTitleContext.Provider
            value={titleInHeader ? titleSlot : null}
          >
            <ProjectHeaderActionsContext.Provider
              value={compactProjectHeader ? projectActions : null}
            >
              <ProjectNameContext.Provider value={name}>
                <Outlet
                  context={processView}
                  key={params.id ?? params.projectId ?? 'workspace'}
                />
              </ProjectNameContext.Provider>
            </ProjectHeaderActionsContext.Provider>
          </AppHeaderTitleContext.Provider>
        </main>
      </div>
    </div>
  )
  return (
    <ProcessTabContext.Provider value={processTabs}>
      {shell}
    </ProcessTabContext.Provider>
  )
}
