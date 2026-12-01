import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/capacity/messages'
import CapacityPage from './CapacityPage'

registerNamespace(messages.namespace, messages)
describe('CapacityPage', () => {
  it.each([
    { demand: 4, status: '能力なし', englishStatus: 'No capacity' },
    { demand: null, status: '未設定', englishStatus: 'Not configured' },
  ])(
    'loads authorized demand $demand without manufacturing known values, expands contribution and recalculates through API',
    async ({ demand, status, englishStatus }) => {
      const getCapacity = vi.fn().mockResolvedValue({
        calculatedAt: '2026-11-26T00:00:00Z',
        items: [
          {
            resourceId: 'r1',
            date: '2026-11-26',
            capacity: 0,
            demand,
            remaining: demand === null ? null : -demand,
            unit: 'h',
            processIds: ['p1'],
          },
        ],
      })
      const api = {
        getCapacity,
        getSession: vi.fn().mockResolvedValue({
          authenticated: true,
          user: { roles: ['employee'] },
        }),
        getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
        list: vi.fn(async (resource: string) => ({
          items:
            resource === 'resources'
              ? [
                  {
                    id: 'r1',
                    parentId: null,
                    name: 'Design',
                    names: { ja: '設計', en: 'Design' },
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
      expect(await screen.findByText(status)).toBeInTheDocument()
      if (demand === null) {
        const cells = within(screen.getByRole('table')).getAllByRole('cell')
        expect(cells[3]).toHaveTextContent('—')
        expect(cells[4]).toHaveTextContent('—')
        expect(cells[6]).toHaveTextContent('—')
        expect(screen.queryByText('能力なし')).not.toBeInTheDocument()
      }
      expect(screen.queryByText(/Infinity/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /寄与工程/ }))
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
        screen.getByRole('heading', { name: 'Resource capacity' }),
      ).toBeInTheDocument()
      expect(screen.getByText(englishStatus)).toBeInTheDocument()
      await act(async () => {
        await i18n.changeLanguage('ja')
      })
    },
  )
})
