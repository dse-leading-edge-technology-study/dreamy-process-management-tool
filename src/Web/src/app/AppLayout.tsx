import { useEffect, useState } from 'react'
import { NavLink, Outlet, useParams } from 'react-router-dom'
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
  LayoutDashboard,
  GitBranch,
  ChartNoAxesCombined,
} from 'lucide-react'
import { i18n, useTranslation } from '../shared/i18n'
import { useSession, usePreferences } from '../shared/api'
import { useTheme } from '../shared/hooks'
import { IconButton } from '../shared/ui'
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
const projectNavigation = [
  ['', 'overview'],
  ['/wbs', 'wbs'],
  ['/processes', 'processes'],
  ['/gantt', 'gantt'],
  ['/generation', 'generation'],
  ['/capacity', 'capacity'],
  ['/versions', 'versions'],
]
const projectSelectionNavigation = [
  { target: 'overview', key: 'summary', icon: LayoutDashboard },
  { target: 'wbs', key: 'wbs', icon: ListChecks },
  { target: 'processes', key: 'processes', icon: GitBranch },
  { target: 'capacity', key: 'capacity', icon: ChartNoAxesCombined },
] as const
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
  useEffect(() => {
    if (preferredTheme) setTheme(preferredTheme)
  }, [preferredTheme, setTheme])
  useEffect(() => {
    if (preferredLocale && i18n.resolvedLanguage !== preferredLocale)
      void i18n.changeLanguage(preferredLocale)
  }, [preferredLocale])
  const accountLabel =
    (userLabel ?? session.data?.user?.name)?.trim() || undefined
  const initials =
    (userInitials ?? session.data?.user?.initials)?.trim() ||
    accountLabel?.slice(0, 1).toUpperCase()
  const photoUrl =
    userPhotoUrl === undefined ? session.data?.user?.photoUrl : userPhotoUrl
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null)
  const params = useParams()
  const projectId = params.id ?? params.projectId
  const [collapsed, setCollapsed] = useState(false)
  return (
    <div className={styles.shell} data-collapsed={collapsed}>
      <a href="#main-content" className={styles.skip}>
        {t('skip')}
      </a>
      <header className={styles.header}>
        <div className={styles.brand}>
          <IconButton
            variant="ghost"
            label={t('menu')}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <Menu size={18} /> : <PanelLeftClose size={18} />}
          </IconButton>
          <span className={styles.brandMark} aria-hidden="true">
            P
          </span>
          <span>Process Workspace</span>
        </div>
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
      <aside className={styles.sidebar} aria-label={t('navigation')}>
        <nav>
          {navigation.map(({ to, key, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              aria-label={t(key)}
              title={t(key)}
              end={to === '/admin'}
              className={({ isActive }) =>
                `${styles.navLink} ${isActive ? styles.active : ''}`
              }
            >
              <Icon size={17} aria-hidden="true" />
              <span>{t(key)}</span>
            </NavLink>
          ))}
        </nav>
        {!projectId && (
          <nav
            className={styles.selectionNavigation}
            aria-label={t('projectSelectionNavigation')}
          >
            {projectSelectionNavigation.map(({ target, key, icon: Icon }) => (
              <NavLink
                key={target}
                to={`/projects?target=${target}`}
                aria-label={t(key)}
                title={t(key)}
                className={styles.navLink}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{t(key)}</span>
              </NavLink>
            ))}
          </nav>
        )}
      </aside>
      <div className={styles.workspace}>
        {projectId && (
          <nav
            className={styles.projectNav}
            aria-label={t('projectNavigation')}
          >
            {projectName && (
              <strong className={styles.projectName}>{projectName}</strong>
            )}
            <div className={styles.projectLinks}>
              {projectNavigation.map(([suffix, key]) => (
                <NavLink
                  key={key}
                  to={`/projects/${encodeURIComponent(projectId)}${suffix}`}
                  end
                  className={({ isActive }) =>
                    `${styles.projectLink} ${isActive ? styles.projectActive : ''}`
                  }
                >
                  {t(key)}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
        <main id="main-content" className={styles.main} tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
