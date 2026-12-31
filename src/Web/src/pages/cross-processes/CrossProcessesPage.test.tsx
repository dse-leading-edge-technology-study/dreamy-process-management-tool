import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import CrossProcessesPage from './CrossProcessesPage'
import styles from './cross-processes.module.css'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({
    databaseName: crypto.randomUUID(),
    scenario: { projectIds: ['project-1', 'project-2'] },
  })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  await api.dispose()
})
function Destination() {
  const location = useLocation()
  return <p>{location.pathname}</p>
}
function setup() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={['/cross-projects/process-types']}>
          <Routes>
            <Route
              path="/cross-projects/process-types"
              element={<CrossProcessesPage />}
            />
            <Route
              path="/projects/:id/processes/:processId"
              element={<Destination />}
            />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

it('shows only the chosen type across projects, filters by project status and opens process detail', async () => {
  const project = await api.get('projects', 'project-1')
  const process = await api.get('processes', 'process-1-2')
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  await screen.findByRole('region', { name: '工程一覧' })
  const href = `/projects/${project.id}/processes/${process.id}`
  const findLink = () =>
    within(screen.getByRole('region', { name: '工程一覧' }))
      .getAllByRole('link', { name: process.names.ja })
      .find((link) => link.getAttribute('href') === href)
  await waitFor(() => expect(findLink()).toBeDefined())
  expect(screen.getByRole('region', { name: 'ガント' })).toBeInTheDocument()
  await userEvent.selectOptions(
    screen.getByLabelText('案件状態'),
    project.status,
  )
  await waitFor(() => expect(findLink()).toBeDefined())
  fireEvent.change(screen.getByLabelText('期間開始'), {
    target: { value: '2030-01-01' },
  })
  expect(await screen.findByText('該当する工程がありません')).toBeVisible()
  fireEvent.change(screen.getByLabelText('期間開始'), { target: { value: '' } })
  await waitFor(() => expect(findLink()).toBeDefined())
  await userEvent.click(findLink()!)
  expect(
    await screen.findByText(`/projects/${project.id}/processes/${process.id}`),
  ).toBeVisible()
})

it('clears invalid date text as well as the applied filter', async () => {
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  fireEvent.change(screen.getByLabelText('期間開始'), {
    target: { value: '2026-11-01' },
  })
  await screen.findByRole('region', { name: '工程一覧' })
  fireEvent.change(screen.getByLabelText('期間開始'), {
    target: { value: 'bad' },
  })
  expect(screen.getByLabelText('期間開始')).toHaveAttribute(
    'aria-invalid',
    'true',
  )
  expect(screen.queryByText('読み込み中')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
  expect(screen.getByLabelText('期間開始')).toHaveValue('')
  expect(screen.getByLabelText('期間開始')).toHaveAttribute(
    'aria-invalid',
    'false',
  )
})

it('reports retrieval failures and allows retry', async () => {
  const original = api.list.bind(api)
  const list = vi.spyOn(api, 'list')
  let fail = true
  list.mockImplementation((resource, filters, signal) => {
    if (resource === 'processes' && fail) {
      fail = false
      return Promise.reject(new Error('unavailable'))
    }
    return original(resource, filters, signal)
  })
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  await userEvent.click(await screen.findByRole('button', { name: '再試行' }))
  expect(await screen.findByRole('region', { name: '工程一覧' })).toBeVisible()
})

it('loads every page of matching processes', async () => {
  const original = api.list.bind(api)
  const list = vi.spyOn(api, 'list')
  list.mockImplementation((resource, filters, signal) =>
    original(
      resource,
      resource === 'processes' ? { ...filters, limit: 3 } : filters,
      signal,
    ),
  )
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  const table = await screen.findByRole('region', { name: '工程一覧' })
  const links = within(table).getAllByRole('link')
  expect(
    links.some((link) => link.getAttribute('href')?.includes('project-2')),
  ).toBe(true)
  expect(
    list.mock.calls.some(
      ([resource, filters]) =>
        resource === 'processes' && Boolean(filters?.cursor),
    ),
  ).toBe(true)
})

it('does not show a progress fill when aggregate progress is unset', async () => {
  const project = await api.get('projects', 'project-1')
  const process = await api.get('processes', 'process-1-1')
  expect(process.progressUnset).toBe(true)
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  const gantt = await screen.findByRole('region', { name: 'ガント' })
  const bar = await within(gantt).findByRole('button', {
    name: `${project.names.ja} / ${process.names.ja}: ${process.startDate} – ${process.endDate}`,
  })
  expect(bar.parentElement?.querySelector('[aria-hidden="true"]')).toBeNull()
})

it('marks milestone processes at their planned completion date', async () => {
  const milestone = await api.get('processes', 'process-1-1')
  const ordinary = await api.get('processes', 'process-1-2')
  await api.update('processes', milestone.id, {
    version: milestone.version,
    milestone: true,
  })
  await api.update('processes', ordinary.id, {
    version: ordinary.version,
    milestone: false,
  })
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  const gantt = await screen.findByRole('region', { name: 'ガント' })
  expect(
    await within(gantt).findByRole('img', {
      name: `マイルストーン: ${milestone.names.ja} ${milestone.endDate}`,
    }),
  ).toBeVisible()
  expect(
    within(gantt).queryByRole('img', {
      name: `マイルストーン: ${ordinary.names.ja} ${ordinary.endDate}`,
    }),
  ).not.toBeInTheDocument()
})

it('uses the current type color unless a process has its own color', async () => {
  const project = await api.get('projects', 'project-1')
  const first = await api.get('processes', 'process-1-1')
  const second = await api.get('processes', 'process-1-2')
  await api.update('processes', first.id, {
    version: first.version,
    barColor: null,
    defaultBarColor: '#111111',
  })
  await api.update('processes', second.id, {
    version: second.version,
    barColor: '#123456',
  })
  const metadata = await api.getProcessMetadata(project.id)
  vi.spyOn(api, 'getProcessMetadata').mockResolvedValue({
    ...metadata,
    processTypes: metadata.processTypes.map((type) =>
      type.id === 'WORK' ? { ...type, color: '#abcdef' } : type,
    ),
  })
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  const gantt = await screen.findByRole('region', { name: 'ガント' })
  for (const [process, color] of [
    [first, '#abcdef'],
    [second, '#123456'],
  ] as const) {
    const bar = await within(gantt).findByRole('button', {
      name: `${project.names.ja} / ${process.names.ja}: ${process.startDate} – ${process.endDate}`,
    })
    expect(bar.parentElement?.style.getPropertyValue('--bar-color')).toBe(color)
  }
})

it('uses the same wording as the project list entry for its heading', () => {
  setup()

  expect(
    screen.getByRole('heading', { name: '工程種別で見る' }),
  ).toBeInTheDocument()
})

it('shows reversed-period feedback associated with the end-date filter', async () => {
  setup()
  await screen.findByRole('option', { name: '作業' })
  fireEvent.change(screen.getByLabelText('期間開始'), {
    target: { value: '2027-02-01' },
  })
  fireEvent.change(screen.getByLabelText('期間終了'), {
    target: { value: '2027-01-31' },
  })

  const endDate = screen.getByLabelText('期間終了')
  const error = screen.getByText('終了日は開始日以降にしてください')
  expect(endDate).toHaveAttribute('aria-invalid', 'true')
  expect(endDate).toHaveAttribute('aria-describedby', error.id)
  expect(endDate).toHaveClass(styles.dateEndFilter)
})

it('keeps the process list and Gantt in the same order after header sorting', async () => {
  setup()
  await screen.findByRole('option', { name: '作業' })
  await userEvent.selectOptions(screen.getByLabelText('工程種別'), 'WORK')
  const table = await screen.findByRole('region', { name: '工程一覧' })
  const gantt = await screen.findByRole('region', { name: 'ガント' })
  const header = within(table).getByRole('columnheader', { name: '案件番号' })
  const toggle = within(header).getByRole('button')
  await userEvent.click(toggle)
  await userEvent.click(toggle)
  expect(header).toHaveAttribute('aria-sort', 'descending')
  expect(within(table).getAllByRole('link')[0].getAttribute('href')).toContain(
    '/project-2/',
  )
  const project = await api.get('projects', 'project-2')
  expect(within(gantt).getAllByRole('button')[0]).toHaveAccessibleName(
    expect.stringContaining(project.names.ja),
  )
})
