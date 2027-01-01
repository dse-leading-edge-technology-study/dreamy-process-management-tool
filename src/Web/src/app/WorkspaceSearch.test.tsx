import 'fake-indexeddb/auto'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider } from '../shared/api'
import { createStubApi, type StubApi } from '../shared/api/stub'
import { syntheticUser } from '../shared/api/seed'
import { i18n } from '../shared/i18n'
import { AppProviders } from './AppProviders'
import { WorkspaceSearch } from './WorkspaceSearch'

let api: StubApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('ja')
})
function renderSearch(path = '/') {
  render(
    <AppProviders>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[path]}>
          <WorkspaceSearch user={syntheticUser} />
        </MemoryRouter>
      </ApiProvider>
    </AppProviders>,
  )
}
afterEach(async () => {
  cleanup()
  await api.dispose()
})

it('removes stale suggestions, distinguishes failure from no matches and retries with current access', async () => {
  renderSearch()
  const open = screen.getByRole('button', { name: '全案件を検索' })
  fireEvent.click(open)
  const search = (value: string) =>
    fireEvent.change(screen.getByRole('searchbox'), { target: { value } })
  search('004-3-2')
  expect(await screen.findAllByRole('link')).toHaveLength(6)
  api.setScenario({ failure: 'network' })
  search('004-3-1')
  expect(screen.queryAllByRole('link')).toHaveLength(0)
  const retry = await screen.findByRole('button', { name: '再試行' })
  api.setScenario({ projectIds: ['project-1'] })
  fireEvent.click(retry)
  expect(await screen.findByText(/一致する項目がありません/)).toBeVisible()
  fireEvent.click(screen.getByTitle('閉じる'))
  fireEvent.click(open)
  const recent = await screen.findByRole('region', { name: '最近開いた項目' })
  expect(within(recent).getByRole('link')).toHaveAttribute(
    'href',
    '/projects/project-1/processes/process-1-3',
  )
})

it.each([
  ['/jobs?projectId=project-1&q=foo&status=failed', '&q=foo&status=failed'],
  ['/jobs?projectId=project-2&q=foo&status=failed', ''],
  ['/alerts?projectId=project-1&q=foo&status=failed', ''],
])(
  'links to document and project by ID, keeping only same-project job filters from %s',
  async (path, filters) => {
    renderSearch(path)
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      name: '東工場見積書',
      fileName: 'quote.pdf',
      content: 'AQID',
      contentEncoding: 'base64',
      mediaType: 'application/pdf',
      idempotencyKey: 'attachment',
    })
    fireEvent.click(screen.getByRole('button', { name: '全案件を検索' }))
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: '東工場' },
    })
    expect(
      await screen.findByRole('link', { name: /東工場見積書/ }),
    ).toHaveAttribute(
      'href',
      `/jobs?projectId=project-1${filters}&jobId=${job.id}`,
    )
    const projects = screen.getByRole('region', { name: '案件' })
    expect(within(projects).getByRole('link')).toHaveAttribute(
      'href',
      '/projects/project-1',
    )
  },
)
