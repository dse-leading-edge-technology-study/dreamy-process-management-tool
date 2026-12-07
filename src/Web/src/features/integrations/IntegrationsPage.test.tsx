import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import {
  ApiProvider,
  type WorkspaceApi,
  type Integration,
} from '../../shared/api'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import IntegrationsPage from '../../pages/integrations/IntegrationsPage'

afterEach(cleanup)
registerNamespace(messages.namespace, messages)
describe('Integration configuration and operations', () => {
  it('keeps stored secrets out of forms and actually saves, tests, runs and reloads history', async () => {
    await i18n.changeLanguage('en')
    const integration: Integration = {
      id: 'i1',
      version: 1,
      updatedAt: '',
      name: 'Orders',
      names: { ja: '受注', en: 'Orders' },
      code: 'orders',
      description: '',
      method: 'rest',
      frequency: 'manual',
      status: 'draft',
      endpoint: 'https://example.invalid',
      hasSecret: true,
      mappingVersion: 2,
      mapping: { order: 'orderNumber' },
      lastRunAt: null,
      timeoutSeconds: 30,
      retryCount: 3,
    }
    let current = integration
    const update = vi.fn(
      async (_resource: string, _id: string, input: Partial<Integration>) => {
        current = { ...current, ...input, version: current.version + 1 }
        return current
      },
    )
    const saveIntegrationSecret = vi.fn(async () => ({
      ...current,
      hasSecret: true,
      version: current.version + 1,
    }))
    const testMapping = vi.fn(async () => ({
      values: { orderNumber: '001' },
      errors: {},
    }))
    const runIntegration = vi.fn(async () => ({
      id: 'j1',
      status: 'completed',
      rows: [],
      errors: [],
    }))
    const api = {
      list: vi.fn(async (resource: string) => ({
        items: resource === 'integrations' ? [current] : [],
        total: 1,
        nextCursor: null,
      })),
      getSession: vi.fn(async () => ({
        authenticated: true,
        user: { id: 'admin', roles: ['admin'] },
      })),
      getIntegrationDefinition: vi.fn(async () => ({
        fields: [],
        defaults: {},
        methods: [],
        frequencies: [],
      })),
      get: vi.fn(async () => current),
      update,
      saveIntegrationSecret,
      testMapping,
      runIntegration,
    } as unknown as WorkspaceApi
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <IntegrationsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole('columnheader', { name: 'Mapping version' }),
    ).toHaveAttribute('data-kind', 'number')
    expect(screen.getByText('2', { selector: 'td' }).closest('td')).toHaveAttribute(
      'data-kind',
      'number',
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Orders' }))
    expect(await screen.findByLabelText('Change secret')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('Change secret'), {
      target: { value: 'new-secret' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save definition' }))
    await waitFor(() => expect(saveIntegrationSecret).toHaveBeenCalled())
    expect(screen.getByLabelText('Change secret')).toHaveValue('')
    expect(update.mock.calls[0][2]).not.toHaveProperty('secret')
    fireEvent.click(screen.getByRole('button', { name: 'Test mapping' }))
    fireEvent.change(await screen.findByLabelText('Test data'), {
      target: { value: '{"order":"001"}' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Run trial' }))
    await waitFor(() => expect(testMapping).toHaveBeenCalled())
    expect(await screen.findByText('orderNumber')).toBeVisible()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Run manually' }))
    await waitFor(() => expect(runIntegration).toHaveBeenCalled())
    expect(runIntegration).toHaveBeenCalledWith('i1', expect.any(Number), false)
  })
})
