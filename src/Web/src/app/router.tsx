import {
  Link,
  Navigate,
  createBrowserRouter,
  isRouteErrorResponse,
  useRouteError,
} from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { registerNamespace, useTranslation } from '../shared/i18n'
import { Button, ErrorState } from '../shared/ui'

registerNamespace('routing', {
  ja: {
    notFound: 'ページが見つかりません',
    unavailable: 'ページを開けませんでした',
    projects: 'プロジェクト一覧へ',
    retry: '再読み込み',
    loading: '読み込み中',
  },
  en: {
    notFound: 'Page not found',
    unavailable: 'Unable to open this page',
    projects: 'Go to projects',
    retry: 'Reload',
    loading: 'Loading',
  },
})

function RoutePending() {
  const { t } = useTranslation('routing')
  return (
    <main>
      <p role="status">{t('loading')}</p>
    </main>
  )
}

function ProjectsRedirect() {
  const { t } = useTranslation('routing')
  return (
    <>
      <Navigate to="/projects" replace />
      <p role="status">{t('loading')}</p>
    </>
  )
}

function RouteFailure() {
  const error = useRouteError()
  const { t } = useTranslation('routing')
  return (
    <main>
      <ErrorState
        title={t(
          isRouteErrorResponse(error) && error.status === 404
            ? 'notFound'
            : 'unavailable',
        )}
        action={
          <>
            <Link to="/projects">{t('projects')}</Link>
            <Button onClick={() => window.location.reload()}>
              {t('retry')}
            </Button>
          </>
        }
      />
    </main>
  )
}

export const router = createBrowserRouter([
  {
    path: '/sign-in',
    lazy: async () => ({
      Component: (await import('../pages/sign-in/SignInPage')).default,
    }),
    errorElement: <RouteFailure />,
    HydrateFallback: RoutePending,
  },
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteFailure />,
    HydrateFallback: RoutePending,
    children: [
      { index: true, element: <ProjectsRedirect /> },
      {
        path: 'projects',
        lazy: async () => ({
          Component: (await import('../pages/projects/ProjectsPage')).default,
        }),
      },
      {
        path: 'projects/:id',
        lazy: async () => ({
          Component: (await import('../pages/summary/SummaryPage')).default,
        }),
      },
      {
        path: 'my-work',
        lazy: async () => ({
          Component: (await import('../pages/my-work/MyWorkPage')).default,
        }),
      },
      {
        path: 'projects/:id/wbs',
        lazy: async () => ({
          Component: (await import('../pages/wbs/WbsPage')).default,
        }),
      },
      {
        path: 'projects/:id/processes',
        lazy: async () => ({
          Component: (await import('../pages/processes/ProcessesPage')).default,
        }),
      },
      {
        path: 'projects/:id/gantt',
        lazy: async () => ({
          Component: (await import('../pages/processes/ProcessesPage')).default,
        }),
      },
      {
        path: 'projects/:id/processes/:processId',
        lazy: async () => ({
          Component: (await import('../pages/process-detail/ProcessDetailPage'))
            .default,
        }),
      },
      {
        path: 'cross-projects/gantt',
        lazy: async () => ({
          Component: (await import('../pages/processes/ProcessesPage')).default,
        }),
      },
      {
        path: 'projects/:id/generation',
        lazy: async () => ({
          Component: (await import('../pages/generation/GenerationPage'))
            .default,
        }),
      },
      {
        path: 'projects/:id/capacity',
        lazy: async () => ({
          Component: (await import('../pages/capacity/CapacityPage')).default,
        }),
      },
      {
        path: 'alerts',
        lazy: async () => ({
          Component: (await import('../pages/alerts/AlertsPage')).default,
        }),
      },
      {
        path: 'jobs',
        lazy: async () => ({
          Component: (await import('../pages/jobs/JobsPage')).default,
        }),
      },
      {
        path: 'admin/integrations',
        lazy: async () => ({
          Component: (await import('../pages/integrations/IntegrationsPage'))
            .default,
        }),
      },
      {
        path: 'admin',
        lazy: async () => ({
          Component: (await import('../pages/admin/AdminPage')).default,
        }),
      },
      {
        path: 'approvals',
        lazy: async () => ({
          Component: (await import('../pages/approvals/ApprovalsPage')).default,
        }),
      },
      {
        path: 'projects/:id/versions',
        lazy: async () => ({
          Component: (await import('../pages/versions/VersionsPage')).default,
        }),
      },
      {
        path: 'settings',
        lazy: async () => ({
          Component: (await import('../pages/settings/SettingsPage')).default,
        }),
      },
    ],
  },
])
