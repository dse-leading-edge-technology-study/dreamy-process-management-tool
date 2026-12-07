import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/capacity/messages'
import CapacityPage from './CapacityPage'

registerNamespace(messages.namespace, messages)

it('shows combined load, filters by project, and switches the chart', async () => {
  const api = {
    getSession: vi
      .fn()
      .mockResolvedValue({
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
    <MemoryRouter initialEntries={['/capacity']}>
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
  const cell = await screen.findByRole('button', {
    name: /資源.*137\.5%.*過負荷/,
  })
  await user.click(cell)
  const dialog = screen.getByRole('dialog', { name: '寄与工程' })
  expect(within(dialog).getByText('案件A')).toBeVisible()
  expect(within(dialog).getByText('案件B')).toBeVisible()
  await user.click(within(dialog).getByRole('button', { name: '閉じる' }))
  await user.click(screen.getByRole('button', { name: /案件/ }))
  await user.click(await screen.findByRole('option', { name: '案件A' }))
  expect(
    await screen.findByRole('button', { name: /資源.*62\.5%/ }),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: /グラフ形式/ }))
  await user.click(await screen.findByRole('option', { name: '負荷率' }))
  expect(screen.getByRole('img', { name: /負荷率/ })).toBeVisible()
})
