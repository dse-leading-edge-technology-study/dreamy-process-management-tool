import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processes } from '../../pages/processes/messages'
import { processDetail } from '../../pages/process-detail/messages'
import { SearchDrawer } from './SearchDrawer'

let api: ReturnType<typeof createStubApi>
beforeEach(() => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
it('retains sorting in saved display settings while hierarchy temporarily suppresses it', async () => {
  registerNamespace('processes', processes)
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['preferences'], await api.getPreferences())
  render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <SearchDrawer
          filters={{ projectId: 'project-1' }}
          settings={{
            columns: ['status'],
            columnWidths: {},
            groupBy: '',
            aggregate: 'none',
            sorts: [{ field: 'name', direction: 'asc' }],
            expandedIds: ['process-1-1'],
            timeline: { labelWidth: 540, columns: ['name', 'assignees'] },
          }}
          metadata={undefined}
          mode="list"
          onClose={() => {}}
          onApply={() => {}}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  await userEvent.type(screen.getByLabelText('View name'), 'Sorted hierarchy')
  await userEvent.click(screen.getByRole('button', { name: 'Save view' }))
  await waitFor(async () => {
    const view = (await api.getPreferences()).views.find(
      (view) => view.name === 'Sorted hierarchy',
    )
    expect(view?.sorts).toEqual([{ field: 'name', direction: 'asc' }])
    expect(view?.filters.sorts).toEqual([])
    expect(view?.timeline).toEqual({
      labelWidth: 540,
      columns: ['name', 'assignees'],
    })
  })
})
it('blocks saving until preferences are available', async () => {
  registerNamespace('processes', processes)
  await i18n.changeLanguage('en')
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { enabled: false } } })
      }
    >
      <ApiProvider api={api}>
        <SearchDrawer
          filters={{}}
          settings={{
            columns: [],
            columnWidths: {},
            groupBy: '',
            aggregate: 'none',
            sorts: [],
            expandedIds: [],
          }}
          metadata={undefined}
          mode="list"
          onClose={() => {}}
          onApply={() => {}}
        />
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(screen.getByRole('button', { name: 'Save view' })).toBeDisabled()
})
