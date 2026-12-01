import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiError, ApiProvider } from '../../shared/api'
import userEvent from '@testing-library/user-event'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { exportProcesses } from '../documents/exports'
import JobsPage from '../../pages/jobs/JobsPage'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  await i18n.changeLanguage('ja')
  for (const api of clients.splice(0)) await api.dispose()
})
it('shows authorized lookup failure without leaking the raw project ID and allows retry', async () => {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  const project = await api.get('projects', 'project-1')
  const file = await exportProcesses([], { locale: 'ja', format: 'xlsx' })
  const job = await api.createExport({
    projectId: project.id,
    name: 'protected-export',
    format: 'xlsx',
    content: file.content,
    fileName: file.fileName,
    mediaType: file.mediaType,
    contentEncoding: 'base64',
    idempotencyKey: crypto.randomUUID(),
  })
  const original = api.get.bind(api)
  const lookup = vi
    .spyOn(api, 'get')
    .mockImplementation((resource, id, signal) =>
      resource === 'projects'
        ? Promise.reject(
            new ApiError({
              type: 'x',
              title: 'forbidden',
              status: 403,
              code: 'forbidden',
              correlationId: 'lookup-denied',
            }),
          )
        : original(resource, id, signal),
    )
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[`/jobs?jobId=${job.id}`]}>
          <JobsPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const dialog = await screen.findByRole('dialog', { name: '処理詳細' })
  await within(dialog).findByText(/lookup-denied/)
  expect(dialog).not.toHaveTextContent(project.id)
  lookup.mockRestore()
  await userEvent
    .setup()
    .click(within(dialog).getByRole('button', { name: '再試行' }))
  await within(dialog).findByText(project.names.ja)
}, 15000)
describe.each(['ja', 'en'] as const)(
  'human-readable output conditions (%s)',
  (locale) => {
    it('shows authorized project and selected filters without raw transport fields', async () => {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      await i18n.changeLanguage(locale)
      await api.savePreferences({ ...(await api.getPreferences()), locale })
      const project = await api.get('projects', 'project-1')
      const file = await exportProcesses([], { locale, format: 'xlsx' })
      const job = await api.createExport({
        projectId: project.id,
        name: 'authorized-export',
        format: 'xlsx',
        content: file.content,
        fileName: file.fileName,
        mediaType: file.mediaType,
        contentEncoding: 'base64',
        idempotencyKey: crypto.randomUUID(),
        conditions: {
          projectId: project.id,
          search: 'selected words',
          status: 'not-started',
          startDate: '2026-11-01',
          sort: 'order',
          direction: 'asc',
          limit: 1000,
        },
        exportScope: 'columns',
        exportColumns: ['id', 'version', 'action', 'name'],
      })
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ApiProvider api={api}>
            <MemoryRouter initialEntries={[`/jobs?jobId=${job.id}`]}>
              <JobsPage />
            </MemoryRouter>
          </ApiProvider>
        </QueryClientProvider>,
      )
      const dialog = await screen.findByRole('dialog', {
        name: locale === 'ja' ? '処理詳細' : 'Job details',
      })
      await within(dialog).findByText(project.names[locale])
      expect(
        within(dialog).getByText(
          locale === 'ja' ? '出力条件' : 'Export conditions',
        ),
      ).toBeInTheDocument()
      expect(within(dialog).getByText('selected words')).toBeInTheDocument()
      expect(
        within(dialog).getByText(locale === 'ja' ? '未着手' : 'Not started'),
      ).toBeInTheDocument()
      expect(within(dialog).getByText('Excel (.xlsx)')).toBeInTheDocument()
      expect(
        within(dialog).getByText(
          locale === 'ja' ? '列を指定' : 'Choose columns',
        ),
      ).toBeInTheDocument()
      expect(
        within(dialog).getByText(
          locale === 'ja'
            ? '固定 ID, 更新版, 操作, 名称'
            : 'Stable ID, Revision, Action, Name',
        ),
      ).toBeInTheDocument()
      expect(dialog).not.toHaveTextContent('"projectId"')
      expect(dialog).not.toHaveTextContent('"direction"')
      expect(dialog).not.toHaveTextContent('"limit"')
      expect(dialog).not.toHaveTextContent('project-1')
    }, 15000)
  },
)
