import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/capacity/messages'
import CapacityPage from './CapacityPage'

vi.mock('chart.js/auto', () => ({
  default: class {
    destroy() {}
  },
}))

registerNamespace(messages.namespace, messages)
describe('CapacityPage', () => {
  it.each([
    {
      demand: 4,
      capacity: 0,
      status: '能力なし',
      englishStatus: 'No capacity',
    },
    {
      demand: null,
      capacity: 0,
      status: '未設定',
      englishStatus: 'Not configured',
    },
    {
      demand: 1.77,
      capacity: null,
      status: '未設定',
      englishStatus: 'Not configured',
    },
  ])(
    'loads demand $demand with capacity $capacity without manufacturing known values, expands contribution and recalculates through API',
    async ({ demand, capacity, status, englishStatus }) => {
      const getCapacity = vi.fn().mockResolvedValue({
        calculatedAt: '2026-11-26T00:00:00Z',
        policy: {
          warningThreshold: 90,
          overloadThreshold: 100,
          weekStartsOn: 0,
        },
        items: [
          {
            resourceId: 'r1',
            date: '2026-11-26',
            capacity,
            demand,
            remaining: demand === null || capacity === null ? null : -demand,
            unit: 'h',
            processIds: ['p1'],
          },
          {
            resourceId: 'r1',
            date: '2026-11-27',
            capacity: 8,
            demand: 0,
            remaining: 8,
            unit: 'h',
            processIds: [],
          },
          {
            resourceId: 'r2',
            date: '2026-11-27',
            capacity: 2,
            demand: 3,
            remaining: -1,
            unit: 'h',
            processIds: ['p1'],
          },
        ],
      })
      const api = {
        getCapacity,
        get: vi.fn().mockResolvedValue({
          id: 'project',
          startDate: '2026-11-26',
          endDate: '2026-11-28',
        }),
        getSession: vi.fn().mockResolvedValue({
          authenticated: true,
          user: { roles: ['employee'] },
        }),
        getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
        list: vi.fn(async (resource: string) => ({
          items:
            resource === 'projects'
              ? [
                  {
                    id: 'project',
                    name: '案件',
                    names: { ja: '案件', en: 'Project' },
                  },
                ]
              : resource === 'resources'
                ? [
                    {
                      id: 'r1',
                      parentId: null,
                      name: 'Design',
                      names: { ja: '設計', en: 'Design' },
                      unit: 'h',
                    },
                    {
                      id: 'r2',
                      parentId: 'r1',
                      name: 'Team',
                      names: { ja: '設計班', en: 'Team' },
                      unit: 'h',
                    },
                  ]
                : [
                    {
                      id: 'p1',
                      projectId: 'project',
                      code: 'P01',
                      name: 'Authorized work',
                      names: { ja: '許可された工程', en: 'Authorized work' },
                    },
                  ],
        })),
      } as unknown as WorkspaceApi
      render(
        <MemoryRouter initialEntries={['/capacity']}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <ApiProvider api={api}>
              <Routes>
                <Route path="/capacity" element={<CapacityPage />} />
              </Routes>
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
      const cell = await screen.findByRole('button', {
        name: new RegExp(`設計.*${status}`),
      })
      expect(
        screen.getByRole('img', { name: /設計 · 計画工数と有効工数/ }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('img', { name: /設計班 · 計画工数と有効工数/ }),
      ).not.toBeInTheDocument()
      expect(screen.getByLabelText('開始日')).toHaveValue('2026-11-26')
      expect(screen.getByLabelText('完了日')).toHaveValue('2026-11-28')
      expect(getCapacity).toHaveBeenLastCalledWith(
        'project',
        { startDate: '2026-11-26', endDate: '2026-11-28' },
        expect.any(AbortSignal),
      )
      expect(screen.getByRole('button', { name: /設計.*0%/ })).toBeVisible()
      expect(screen.getByLabelText(/設計.*データなし/)).toBeVisible()
      expect(screen.queryByText(/Infinity/)).not.toBeInTheDocument()
      fireEvent.click(cell)
      if (capacity === null) {
        expect(screen.getByText(/資源の管理者に設定を依頼/)).toBeVisible()
        expect(
          within(screen.getByRole('dialog')).getByText('計画工数')
            .nextElementSibling,
        ).toHaveTextContent('1.77')
      } else {
        expect(
          screen.queryByText(/資源の管理者に設定を依頼/),
        ).not.toBeInTheDocument()
      }
      if (demand === null) {
        expect(
          within(screen.getByRole('dialog')).getByText('計画工数')
            .nextElementSibling,
        ).toHaveTextContent('—')
      }
      expect(await screen.findByText('許可された工程')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
      fireEvent.click(screen.getByRole('button', { name: '最新の情報に更新' }))
      await waitFor(() => expect(getCapacity).toHaveBeenCalledTimes(2))
      expect(
        screen.queryByRole('button', { name: '資源・休日設定' }),
      ).not.toBeInTheDocument()
      await act(async () => {
        await i18n.changeLanguage('en')
      })
      expect(
        screen.getByRole('heading', { name: 'Capacity' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', {
          name: new RegExp(`Design.*${englishStatus}`),
        }),
      ).toBeInTheDocument()
      await act(async () => {
        await i18n.changeLanguage('ja')
      })
      if (demand !== null && capacity !== null) {
        const user = userEvent.setup()
        const branch = screen.getByRole('button', { name: '設計' })
        expect(branch).toHaveAttribute('aria-expanded', 'false')
        await user.click(branch)
        expect(
          screen.getByRole('img', { name: /設計班 · 計画工数と有効工数/ }),
        ).toBeVisible()
        const overload = screen.getByRole('button', {
          name: /設計班.*150%.*過負荷/,
        })
        await user.click(overload)
        expect(
          screen.getByText('寄与工程数').nextElementSibling,
        ).toHaveTextContent('1')
        await user.click(screen.getByRole('button', { name: '閉じる' }))
        await waitFor(() => expect(overload).toHaveFocus())
        await user.click(branch)
        expect(
          screen.queryByRole('button', { name: /設計班.*150%/ }),
        ).not.toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: /表示単位/ }))
        await user.click(await screen.findByRole('option', { name: '週' }))
        expect(
          screen.getByRole('button', {
            name: /設計.*2026-11-26.*2026-11-28.*70%/,
          }),
        ).toBeVisible()
        await user.click(screen.getByRole('button', { name: /表示単位/ }))
        await user.click(await screen.findByRole('option', { name: '月' }))
        expect(
          screen.getByRole('button', {
            name: /設計.*2026-11-26.*2026-11-28.*70%/,
          }),
        ).toBeVisible()
        await user.type(screen.getByRole('combobox', { name: '資源' }), '班')
        await user.click(
          await screen.findByRole('option', { name: '設計 › 設計班' }),
        )
        expect(
          screen.getByRole('button', { name: /設計班.*150%/ }),
        ).toBeVisible()
        expect(
          screen.getByRole('img', { name: /設計班.*計画工数/ }),
        ).toBeVisible()
        const end = screen.getByLabelText('完了日')
        fireEvent.change(end, { target: { value: '2026-11-25' } })
        expect(
          screen.getByText('完了日は開始日以降にしてください'),
        ).toBeVisible()
        fireEvent.change(end, { target: { value: '' } })
        expect(screen.getByText('日付を入力してください')).toBeVisible()
        expect(getCapacity).toHaveBeenCalledTimes(2)
      }
    },
  )
  it('keeps the calculation time when there are no resources to show', async () => {
    const api = {
      getCapacity: vi.fn().mockResolvedValue({
        calculatedAt: '2026-11-26T00:00:00Z',
        policy: { warningThreshold: 90, overloadThreshold: 100 },
        items: [],
      }),
      get: vi.fn().mockResolvedValue({
        id: 'project',
        startDate: '2026-11-26',
        endDate: '2026-11-28',
      }),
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
                  id: 'project',
                  name: '案件',
                  names: { ja: '案件', en: 'Project' },
                },
              ]
            : [],
      })),
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/capacity']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route path="/capacity" element={<CapacityPage />} />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText(/集計日時/)).toHaveTextContent(
      '2026-11-26 09:00',
    )
    expect(
      screen.queryByText('マスの数値は負荷率（%）'),
    ).not.toBeInTheDocument()
  })
  it('shows rounded ratios without percent signs and details in an accessible tooltip', async () => {
    const api = {
      getCapacity: vi.fn().mockResolvedValue({
        calculatedAt: '2026-11-26T00:00:00Z',
        policy: {
          warningThreshold: 90,
          overloadThreshold: 100,
          weekStartsOn: 0,
        },
        items: [
          {
            resourceId: 'r1',
            date: '2026-11-26',
            capacity: 3,
            demand: 10,
            remaining: -7,
            unit: 'h',
            processIds: [],
          },
          {
            resourceId: 'r1',
            date: '2026-11-27',
            capacity: 3,
            demand: 1,
            remaining: 2,
            unit: 'h',
            processIds: [],
          },
          {
            resourceId: 'r1',
            date: '2026-11-28',
            capacity: 1,
            demand: 1000,
            remaining: -999,
            unit: 'h',
            processIds: [],
          },
        ],
      }),
      get: vi.fn().mockResolvedValue({
        id: 'project',
        startDate: '2026-11-26',
        endDate: '2026-11-28',
      }),
      getSession: vi.fn().mockResolvedValue({
        authenticated: true,
        user: { roles: ['employee'] },
      }),
      getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
      list: vi.fn(async (resource: string) => ({
        items:
          resource === 'projects'
            ? [
                {
                  id: 'project',
                  name: '案件',
                  names: { ja: '案件', en: 'Project' },
                },
              ]
            : resource === 'resources'
              ? [
                  {
                    id: 'r1',
                    parentId: null,
                    name: 'Design',
                    names: { ja: '設計', en: 'Design' },
                    unit: 'h',
                  },
                ]
              : [],
      })),
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/capacity']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route path="/capacity" element={<CapacityPage />} />
            </Routes>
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
    const overload = await screen.findByRole('button', {
      name: /設計.*333\.33%.*過負荷/,
    })
    expect(overload).toHaveTextContent(/^333$/)
    expect(
      screen.getByRole('button', { name: /設計.*33\.33%.*通常/ }),
    ).toHaveTextContent(/^33$/)
    expect(
      screen.getByRole('button', { name: /設計.*100,000%/ }),
    ).toHaveTextContent(/^9999\+$/)
    expect(screen.getByText('マスの数値は負荷率（%）')).toBeVisible()
    expect(overload).not.toHaveAttribute('title')

    const user = userEvent.setup()
    await user.hover(overload)
    const tooltip = screen.getByRole('tooltip')
    expect(overload).toHaveAttribute('aria-describedby', tooltip.id)
    expect(tooltip).toHaveTextContent('負荷率: 333.33%')
    expect(tooltip).toHaveTextContent('計画工数: 10')
    expect(tooltip).toHaveTextContent('有効工数: 3')
    expect(tooltip).toHaveTextContent('状態: 過負荷')
    await user.hover(tooltip)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(screen.getByRole('tooltip')).toBe(tooltip)
    await user.unhover(tooltip)
    await waitFor(() =>
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument(),
    )

    act(() => overload.focus())
    expect(screen.getByRole('tooltip')).toHaveTextContent('負荷率: 333.33%')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    await user.hover(overload)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    await user.click(overload)
    expect(
      await screen.findByRole('dialog', { name: '寄与工程' }),
    ).toBeVisible()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    act(() => overload.focus())
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
