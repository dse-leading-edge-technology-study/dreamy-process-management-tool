import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import {
  ApiProvider,
  type WorkspaceApi,
  type Preferences,
} from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import { IntegrationHistory } from './IntegrationHistory'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
it('uses saved date, time, time-zone and number formats and reacts to preference updates', async () => {
  await i18n.changeLanguage('en')
  const preferences: Preferences = {
    version: 1,
    locale: 'en',
    theme: 'system',
    timeZone: 'Asia/Tokyo',
    dateFormat: 'yyyy-MM-dd',
    timeFormat: 'HH:mm',
    numberFormat: 'en',
    density: 'compact',
    weekStartsOn: 1,
    columns: {},
    summaryMetrics: [],
    summaryAlerts: [],
    views: [],
  }
  const job = {
    id: 'formatted-job',
    version: 1,
    kind: 'integration',
    status: 'completed',
    updatedAt: '2026-11-26T01:00:00Z',
    createdBy: 'admin',
    counts: { succeeded: 1234, failed: 0, warning: 0, skipped: 0, held: 0 },
    rows: [],
    errors: [],
    provenance: { sourceId: 'i1', mappingVersion: 1, trial: false },
  }
  const api = {
    list: vi.fn(async () => ({ items: [job], total: 1, nextCursor: null })),
    getPreferences: vi.fn(async () => preferences),
  } as unknown as WorkspaceApi
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <IntegrationHistory integrationId="i1" />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(await screen.findByText('2026-11-26 10:00')).toBeVisible()
  expect(screen.getByText('1,234')).toBeVisible()
  act(() =>
    client.setQueryData(['preferences'], {
      ...preferences,
      version: 2,
      dateFormat: 'dd/MM/yyyy',
      timeFormat: 'h:mm a',
      timeZone: 'America/New_York',
    }),
  )
  expect(await screen.findByText(/25\/11\/2026.*8:00 PM/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'formatted-job' }))
  expect(screen.getAllByText(/25\/11\/2026.*8:00 PM/)).toHaveLength(2)
})
it.each(['failed', 'held'])(
  'corrects only %s units and retains their original row identity',
  async (status) => {
    await i18n.changeLanguage('en')
    const job = {
      id: 'job1',
      version: 1,
      updatedAt: '2026-11-26T01:00:00Z',
      kind: 'integration',
      status,
      rows: [
        { row: 2, values: { code: '001' }, status: 'applied', errors: {} },
        {
          row: 7,
          values: { code: 'bad' },
          inputValues: { code: 'bad' },
          outputValues: { code: null },
          provenance: {
            sourceSystem: 'orders-source',
            sourceLocation: 'orders.csv',
            row: 7,
            targetId: 'order-7',
            importedAt: '2026-11-26T01:00:00Z',
          },
          status,
          errors: { code: ['invalid'] },
        },
      ],
      errors: [],
      createdBy: 'admin',
      provenance: { sourceId: 'i1', mappingVersion: 3, trial: false },
    }
    const retryJob = vi.fn(async () => ({
      ...job,
      version: 2,
      status: 'completed',
    }))
    const api = {
      list: vi.fn(async () => ({ items: [job], total: 1, nextCursor: null })),
      getPreferences: vi.fn(async () => ({ timeZone: 'Asia/Tokyo' })),
      retryJob,
    } as unknown as WorkspaceApi
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <IntegrationHistory integrationId="i1" />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'job1' }))
    const corrections = screen.getByLabelText('Corrected input values')
    expect(screen.getByText('orders.csv')).toBeVisible()
    expect(JSON.parse((corrections as HTMLTextAreaElement).value)).toEqual([
      { code: 'bad', _row: 7 },
    ])
    fireEvent.change(corrections, {
      target: { value: '[{"code":"002","_row":7}]' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Retry failed or held units' }),
    )
    await waitFor(() =>
      expect(retryJob).toHaveBeenCalledWith('job1', 1, expect.any(String), [
        { code: '002', _row: 7 },
      ]),
    )
  },
)
