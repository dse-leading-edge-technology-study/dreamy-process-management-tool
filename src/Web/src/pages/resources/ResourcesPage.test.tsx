import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider, type CreateInput } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/admin/messages'
import ResourcesPage from './ResourcesPage'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace(messages.namespace, messages)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})

it('disables adding children beneath an unpublished resource', async () => {
  const source = await api.get('masters', 'resource-1')
  const input = Object.fromEntries(
    Object.entries(source).filter(
      ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
    ),
  ) as CreateInput<'masters'>
  await api.create('masters', {
    ...input,
    id: 'draft-parent',
    code: 'DRAFT-PARENT',
    name: 'Draft parent',
    names: { ja: '未公開の親', en: 'Draft parent' },
    status: 'draft',
  })

  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ResourcesPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )

  const parent = await screen.findByText('Draft parent')
  const row = parent.closest('li')
  expect(row).not.toBeNull()
  expect(
    within(row!).getByRole('button', { name: 'Add child relationship' }),
  ).toBeDisabled()
})
