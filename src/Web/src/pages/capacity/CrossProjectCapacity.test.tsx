import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/capacity/messages'
import CapacityPage from './CapacityPage'

vi.mock('chart.js/auto', () => ({
  default: class {
    destroy() {}
  },
}))

registerNamespace(messages.namespace, messages)

function BackButton() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>戻る</button>
}

it('shows combined load, filters by project, and switches the chart', async () => {
  const api = {
    getSession: vi.fn().mockResolvedValue({
      authenticated: true,
      user: { roles: ['employee'] },
    }),
    getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
    list: vi.fn(async (kind: string) => ({
      items:
        kind === 'projects'
          ? [
              {
                id: 'a',
                name: '案件A',
                names: { ja: '案件A', en: 'Project A' },
              },
              {
                id: 'b',
                name: '案件B',
                names: { ja: '案件B', en: 'Project B' },
              },
            ]
          : kind === 'resources'
            ? [
                {
                  id: 'r',
                  parentId: null,
                  projectId: null,
                  name: '資源',
                  names: { ja: '資源', en: 'Resource' },
                  unit: 'h',
                },
              ]
            : [
                {
                  id: 'p1',
                  projectId: 'a',
                  code: 'A1',
                  name: '工程A',
                  names: { ja: '工程A', en: 'Process A' },
                  status: 'not-started',
                },
                {
                  id: 'p2',
                  projectId: 'b',
                  code: 'B1',
                  name: '工程B',
                  names: { ja: '工程B', en: 'Process B' },
                  status: 'not-started',
                },
              ],
    })),
    getCapacity: vi.fn(async (id: string, period: { startDate: string }) => ({
      calculatedAt: '2026-11-26T00:00:00Z',
      policy: { warningThreshold: 90, overloadThreshold: 100 },
      items: [
        {
          resourceId: 'r',
          date: period.startDate,
          capacity: 8,
          demand: id === 'a' ? 5 : 6,
          remaining: id === 'a' ? 3 : 2,
          unit: 'h',
          processIds: [id === 'a' ? 'p1' : 'p2'],
        },
      ],
    })),
  } as unknown as WorkspaceApi
  const user = userEvent.setup()
  render(
    <MemoryRouter
      initialEntries={['/capacity?projectId=a', '/capacity']}
      initialIndex={1}
    >
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <BackButton />
          <CapacityPage />
        </ApiProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  const cell = await screen.findByRole('button', {
    name: /資源.*137\.5%.*過負荷/,
  })
  const back = screen.getByRole('button', { name: '戻る' })
  expect(
    vi.mocked(api.list).mock.calls.filter(([kind]) => kind === 'processes'),
  ).toHaveLength(0)
  await user.click(cell)
  const dialog = screen.getByRole('dialog', { name: '寄与工程' })
  expect(await within(dialog).findByText('案件A')).toBeVisible()
  expect(within(dialog).getByText('案件B')).toBeVisible()
  expect(
    vi
      .mocked(api.list)
      .mock.calls.filter(([kind]) => kind === 'processes')[0][1],
  ).toMatchObject({
    conjunction: 'or',
    conditions: [
      { field: 'id', operator: 'eq', value: 'p1' },
      { field: 'id', operator: 'eq', value: 'p2' },
    ],
  })
  fireEvent.click(back)
  expect(
    screen.queryByRole('dialog', { name: '寄与工程' }),
  ).not.toBeInTheDocument()
  expect(
    await screen.findByRole('button', { name: /資源.*62\.5%/ }),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: /案件/ }))
  await user.click(await screen.findByRole('option', { name: '全案件' }))
  await user.click(await screen.findByRole('button', { name: /資源.*137\.5%/ }))
  const reopened = screen.getByRole('dialog', { name: '寄与工程' })
  await user.click(within(reopened).getByRole('button', { name: '閉じる' }))
  await user.click(screen.getByRole('button', { name: /案件/ }))
  await user.click(await screen.findByRole('option', { name: '案件A' }))
  expect(
    await screen.findByRole('button', { name: /資源.*62\.5%/ }),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: /グラフ形式/ }))
  await user.click(await screen.findByRole('option', { name: '負荷率' }))
  expect(screen.getByRole('img', { name: /負荷率/ })).toBeVisible()
})

it('refreshes the project list before retrying or refreshing the capacity aggregate', async () => {
  let projectIds = ['a']
  let failCapacity = true
  let failProjects = false
  let demand = 5
  let projectGate: Promise<void> | undefined
  const api = {
    getSession: vi.fn().mockResolvedValue({
      authenticated: true,
      user: { roles: ['employee'] },
    }),
    getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
    list: vi.fn(async (kind: string) => {
      if (kind === 'projects') {
        if (failProjects) throw new Error('projects unavailable')
        await projectGate
        return {
          items: projectIds.map((id) => ({
            id,
            name: id,
            names: { ja: id, en: id },
          })),
        }
      }
      return {
        items:
          kind === 'resources'
            ? [
                {
                  id: 'r',
                  parentId: null,
                  projectId: null,
                  name: '資源',
                  names: { ja: '資源', en: 'Resource' },
                  unit: 'h',
                },
              ]
            : [],
      }
    }),
    getCapacity: vi.fn(async (id: string, period: { startDate: string }) => {
      if (failCapacity) throw new Error('capacity unavailable')
      return {
        policy: { warningThreshold: 90, overloadThreshold: 100 },
        items: [
          {
            resourceId: 'r',
            date: period.startDate,
            capacity: 8,
            demand: id === 'a' ? demand : 6,
            remaining: 0,
            unit: 'h',
            processIds: [],
          },
        ],
      }
    }),
  } as unknown as WorkspaceApi
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <CapacityPage />
        </ApiProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )

  await screen.findByRole('button', { name: '再試行' })
  failCapacity = false
  projectIds = ['a', 'b']
  await user.click(screen.getByRole('button', { name: '再試行' }))
  expect(
    await screen.findByRole('button', { name: /資源.*137\.5%/ }),
  ).toBeVisible()

  demand = 2
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  expect(
    await screen.findByRole('button', { name: /資源.*100%/ }),
  ).toBeVisible()

  failProjects = true
  const before = vi.mocked(api.getCapacity).mock.calls.length
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  await screen.findByRole('button', { name: '再試行' })
  expect(vi.mocked(api.getCapacity)).toHaveBeenCalledTimes(before)
  failProjects = false
  projectIds = ['a']
  await user.click(screen.getByRole('button', { name: '再試行' }))
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /資源.*25%/ })).toBeVisible(),
  )

  projectIds = ['a', 'b']
  let releaseProjects!: () => void
  projectGate = new Promise((resolve) => {
    releaseProjects = resolve
  })
  const projectCalls = vi
    .mocked(api.list)
    .mock.calls.filter(([kind]) => kind === 'projects').length
  const capacityCalls = vi.mocked(api.getCapacity).mock.calls.length
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  await waitFor(() =>
    expect(
      vi.mocked(api.list).mock.calls.filter(([kind]) => kind === 'projects'),
    ).toHaveLength(projectCalls + 1),
  )
  expect(vi.mocked(api.getCapacity)).toHaveBeenCalledTimes(capacityCalls)
  projectGate = undefined
  releaseProjects()
  expect(
    await screen.findByRole('button', { name: /資源.*100%/ }),
  ).toBeVisible()

  await user.click(screen.getByRole('button', { name: /案件/ }))
  await user.click(await screen.findByRole('option', { name: 'a' }))
  await screen.findByRole('button', { name: /資源.*25%/ })
  const filteredCalls = vi.mocked(api.getCapacity).mock.calls.length
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  await waitFor(() =>
    expect(vi.mocked(api.getCapacity).mock.calls.length).toBeGreaterThan(
      filteredCalls,
    ),
  )
  expect(
    vi
      .mocked(api.getCapacity)
      .mock.calls.slice(filteredCalls)
      .map(([id]) => id),
  ).toEqual(['a'])
})

it('refreshes the resource hierarchy before recalculating and retries a failed resource reload', async () => {
  let parentId = 'a'
  let projectIds = ['p']
  let failResources = false
  let releaseResources: (() => void) | undefined
  let resourceGate: Promise<void> | undefined
  const api = {
    getSession: vi.fn().mockResolvedValue({
      authenticated: true,
      user: { roles: ['employee'] },
    }),
    getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
    list: vi.fn(async (kind: string) => {
      if (kind === 'projects')
        return { items: projectIds.map((id) => ({ id, name: id })) }
      if (kind !== 'resources') return { items: [] }
      if (failResources) throw new Error('resource unavailable')
      await resourceGate
      return {
        items: [
          { id: 'a', name: '部署A', parentId: null, unit: 'h' },
          { id: 'b', name: '部署B', parentId: null, unit: 'h' },
          { id: 'r', name: '担当者', parentId, unit: 'h' },
        ],
      }
    }),
    getCapacity: vi.fn(async (_id: string, period: { startDate: string }) => ({
      policy: { warningThreshold: 90, overloadThreshold: 100 },
      items: [
        {
          resourceId: 'r',
          date: period.startDate,
          capacity: 8,
          demand: 12,
          remaining: -4,
          unit: 'h',
          processIds: [],
        },
      ],
    })),
  } as unknown as WorkspaceApi
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <CapacityPage />
        </ApiProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  expect(
    await screen.findByRole('button', { name: /部署A.*150%/ }),
  ).toBeVisible()
  parentId = 'b'
  projectIds = ['p', 'q']
  resourceGate = new Promise((resolve) => {
    releaseResources = resolve
  })
  const before = vi.mocked(api.getCapacity).mock.calls.length
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  await waitFor(() =>
    expect(
      vi.mocked(api.list).mock.calls.filter(([kind]) => kind === 'resources'),
    ).toHaveLength(2),
  )
  expect(vi.mocked(api.getCapacity)).toHaveBeenCalledTimes(before)
  resourceGate = undefined
  releaseResources?.()
  expect(
    await screen.findByRole('button', { name: /部署B.*300%/ }),
  ).toBeVisible()
  await waitFor(() =>
    expect(vi.mocked(api.getCapacity).mock.calls.length).toBeGreaterThan(
      before,
    ),
  )

  failResources = true
  const beforeFailure = vi.mocked(api.getCapacity).mock.calls.length
  await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
  await screen.findByRole('button', { name: '再試行' })
  expect(vi.mocked(api.getCapacity)).toHaveBeenCalledTimes(beforeFailure)
  failResources = false
  parentId = 'a'
  projectIds = ['p']
  await user.click(screen.getByRole('button', { name: '再試行' }))
  expect(
    await screen.findByRole('button', { name: /部署A.*150%/ }),
  ).toBeVisible()
  await waitFor(() =>
    expect(vi.mocked(api.getCapacity).mock.calls.length).toBeGreaterThan(
      beforeFailure,
    ),
  )
})

it('uses the saved date format in chart labels, descriptions, and zero-capacity warnings', async () => {
  const api = {
    getSession: vi.fn().mockResolvedValue({
      authenticated: true,
      user: { roles: ['employee'] },
    }),
    getPreferences: vi.fn().mockResolvedValue({
      timeZone: 'Asia/Tokyo',
      dateFormat: 'dd/MM/yyyy',
    }),
    list: vi.fn(async (kind: string) => ({
      items:
        kind === 'projects'
          ? [{ id: 'p', name: '案件' }]
          : kind === 'resources'
            ? [{ id: 'r', name: '資源', parentId: null, unit: 'h' }]
            : [],
    })),
    getCapacity: vi.fn().mockResolvedValue({
      policy: { warningThreshold: 90, overloadThreshold: 100 },
      items: [
        {
          resourceId: 'r',
          date: '2026-11-26',
          capacity: 0,
          demand: 4,
          remaining: -4,
          unit: 'h',
          processIds: [],
        },
      ],
    }),
  } as unknown as WorkspaceApi
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <CapacityPage />
        </ApiProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  fireEvent.change(screen.getByLabelText('開始日'), {
    target: { value: '2026-11-26' },
  })
  fireEvent.change(screen.getByLabelText('完了日'), {
    target: { value: '2026-11-28' },
  })
  await screen.findByRole('button', { name: /資源.*能力なし/ })
  await user.click(screen.getByRole('button', { name: /グラフ形式/ }))
  await user.click(await screen.findByRole('option', { name: '負荷率' }))
  await user.click(screen.getByRole('button', { name: /表示単位/ }))
  await user.click(await screen.findByRole('option', { name: '週' }))
  const chart = screen.getByRole('region', { name: '負荷率' })
  expect(chart).toHaveTextContent('26/11/2026 – 28/11/2026')
  expect(
    within(chart).getByText(/26\/11\/2026 – 28\/11\/2026: 能力なし/),
  ).toBeInTheDocument()
  const image = within(chart).getByRole('img', { name: /負荷率/ })
  const descriptionId = image.getAttribute('aria-describedby')?.split(' ')[1]
  expect(descriptionId).not.toBeNull()
  expect(document.getElementById(descriptionId!)).toHaveTextContent(
    '26/11/2026 – 28/11/2026',
  )
  expect(vi.mocked(api.getCapacity)).toHaveBeenLastCalledWith(
    'p',
    { startDate: '2026-11-26', endDate: '2026-11-28' },
    expect.any(AbortSignal),
  )
})
