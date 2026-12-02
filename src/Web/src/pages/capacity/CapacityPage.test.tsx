import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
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
        policy: {
          warningThreshold: 90,
          overloadThreshold: 100,
          weekStartsOn: 1,
        },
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
          {
            resourceId: 'r1',
            date: '2026-11-27',
            capacity: 8,
            demand: 0,
            remaining: 8,
            unit: 'h',
            processIds: [],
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
        <MemoryRouter initialEntries={['/projects/project/capacity']}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <ApiProvider api={api}>
              <Routes>
                <Route
                  path="/projects/:id/capacity"
                  element={<CapacityPage />}
                />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      const cell = await screen.findByRole('button', {
        name: new RegExp(`設計.*${status}`),
      })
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
      if (demand === null) {
        expect(
          screen.getByText('需要工数').nextElementSibling,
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
        screen.getByRole('heading', { name: 'Resource capacity' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', {
          name: new RegExp(`Design.*${englishStatus}`),
        }),
      ).toBeInTheDocument()
      await act(async () => {
        await i18n.changeLanguage('ja')
      })
    },
  )
})
