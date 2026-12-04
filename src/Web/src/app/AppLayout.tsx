import { useEffect, useState, type FocusEvent, type KeyboardEvent } from 'react'
import {
  NavLink,
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  BriefcaseBusiness,
  ListChecks,
  Bell,
  Files,
  CheckCheck,
  Settings2,
  Plug,
  Settings,
  PanelLeftClose,
  Menu,
  UserRound,
} from 'lucide-react'
import { i18n, useTranslation } from '../shared/i18n'
import {
  useSession,
  usePreferences,
  useEntity,
  useCollectionPages,
} from '../shared/api'
import { useMediaQuery, useTheme } from '../shared/hooks'
import { ErrorState, IconButton, SelectField } from '../shared/ui'
import {
  AppHeaderTitleContext,
  ProjectHeaderActionsContext,
} from '../shared/ui/projectHeaderContext'
import styles from './layout.module.css'

const navigation = [
  { to: '/projects', key: 'projects', icon: BriefcaseBusiness },
  { to: '/my-work', key: 'myWork', icon: ListChecks },
  { to: '/alerts', key: 'alerts', icon: Bell },
  { to: '/jobs', key: 'jobs', icon: Files },
  { to: '/approvals', key: 'approvals', icon: CheckCheck },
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
  ['/capacity', 'capacity'],
  ['/versions', 'versions'],
]
function ProjectNavigation({
  projectId,
  projectName,
  actionsRef,
}: {
  projectId: string
  projectName?: string
  actionsRef?: (element: HTMLDivElement | null) => void
}) {
  const { t, i18n } = useTranslation('common')
  const location = useLocation()
  const navigate = useNavigate()
  const project = useEntity('projects', projectId)
  const projects = useCollectionPages('projects', { limit: 10000 })
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const base = `/projects/${encodeURIComponent(projectId)}`
  const suffix = location.pathname.startsWith(`${base}/`)
    ? location.pathname.slice(base.length)
    : ''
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
  const name = project.isError
    ? undefined
    : (projectName ?? (project.data?.names[locale] || project.data?.names.ja))
  return (
    <div
      className={`${styles.projectNav} ${actionsRef ? styles.compactProjectNav : ''}`}
    >
      <nav className={styles.breadcrumb} aria-label={t('breadcrumb')}>
        <Link to="/projects">{t('projects')}</Link>
        <span aria-hidden="true">›</span>
        {!actionsRef && (
          <>
            <strong className={styles.projectName}>
              {name ?? t(project.isError ? 'error' : 'loading')}
            </strong>
            <span aria-hidden="true">›</span>
            <span aria-current="page">{t(currentKey)}</span>
          </>
        )}
        {project.data &&
          !project.isError &&
          projects.data &&
          !projects.isError && (
            <SelectField
              className={styles.projectSelector}
              label={t('switchProject')}
              value={projectId}
              options={(projects.data.some((item) => item.id === projectId)
                ? projects.data
                : [project.data, ...projects.data]
              ).map((item) => ({
                value: item.id,
                label: item.names[locale] || item.names.ja,
              }))}
              onChange={(id) => {
                if (id === projectId) return
                if (location.pathname === '/jobs') {
                  const search = new URLSearchParams(location.search)
                  search.set('projectId', id)
                  search.delete('jobId')
                  navigate(`/jobs?${search}`)
                } else {
                  navigate(
                    `/projects/${encodeURIComponent(id)}${suffix.startsWith('/processes/') ? '/processes' : suffix}`,
                  )
                }
              }}
            />
          )}
        {actionsRef &&
          (!project.data ||
            !projects.data ||
            project.isError ||
            projects.isError) && (
            <span>{name ?? t(project.isError ? 'error' : 'loading')}</span>
          )}
      </nav>
      {(project.isError || projects.isError) && (
        <ErrorState
          title={t('error')}
          onRetry={() => {
            void project.refetch()
            void projects.refetch()
          }}
        />
      )}
      {location.pathname !== '/jobs' && (
        <nav
          className={styles.projectLinks}
          aria-label={t('projectNavigation')}
        >
          {projectNavigation.map(([path, key]) => (
            <NavLink
              key={key}
              to={`${base}${key === 'processWorkspace' && suffix === '/gantt' ? '/gantt' : path}`}
              end={path === ''}
              className={({ isActive }) =>
                `${styles.projectLink} ${isActive ? styles.projectActive : ''}`
              }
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
  return (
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
            onKeyDown={closeOverlayOnEscape}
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
        <div className={styles.account}>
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
          <span>{accountLabel ?? t('account')}</span>
        </div>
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
            projectName={projectName}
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
              <Outlet key={params.id ?? params.projectId ?? 'workspace'} />
            </ProjectHeaderActionsContext.Provider>
          </AppHeaderTitleContext.Provider>
        </main>
      </div>
    </div>
  )
}
