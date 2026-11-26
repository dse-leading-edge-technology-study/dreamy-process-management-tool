import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import { GenerationDetails } from './GenerationDetails'

registerNamespace(messages.namespace, messages)
describe('generation allocation detail', () => {
  it('displays server allocation, rounding, residual target and returned child effort without recomputing them', () => {
    const api = {
      getPreferences: async () => ({
        locale: 'ja',
        dateFormat: 'yyyy-MM-dd',
        timeFormat: 'HH:mm',
        timeZone: 'UTC',
        numberFormat: 'ja',
        weekStartsOn: 1,
      }),
    } as unknown as WorkspaceApi
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <GenerationDetails
            details={{
              templateId: 'published',
              templateVersion: 2,
              validFrom: '2026-01-01',
              validTo: null,
              maxDepth: 10,
              allocation: {
                method: 'equal',
                roundingUnit: 0.1,
                residualTarget: 'last',
                unit: 'h',
                parentEffort: 1,
                allocatedEffort: 1,
                rows: [
                  { entityId: 'a', effort: 0.3, residual: 0 },
                  { entityId: 'b', effort: 0.3, residual: 0 },
                  { entityId: 'c', effort: 0.4, residual: 0.1 },
                ],
              },
            }}
          />
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByText('均等配分')).toBeInTheDocument()
    expect(screen.getByText('最後の子工程')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: '配分結果' })
    expect(within(table).getByText('0.4')).toBeInTheDocument()
    expect(within(table).getByText('0.1')).toBeInTheDocument()
  })
})
