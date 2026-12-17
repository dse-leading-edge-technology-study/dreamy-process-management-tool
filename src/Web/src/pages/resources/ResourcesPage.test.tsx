import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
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

  showResources()
  const parent = await screen.findByRole('button', { name: 'Draft parent' })
  const row = parent.closest('li')
  expect(row).not.toBeNull()
  expect(
    within(row!).getByRole('button', { name: 'Add child resource' }),
  ).toBeDisabled()
})

function showResources() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter>
          <ResourcesPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

it('keeps details accessible but prevents writes for viewers', async () => {
  api.setScenario({ roles: ['employee'] })
  showResources()
  fireEvent.click(await screen.findByRole('button', { name: 'Team 2' }))
  expect(screen.getByText('TEAM-2')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Add resource' })).toBeDisabled()
  expect(screen.queryByText('Resource hierarchy settings')).toBeNull()
})

it('distinguishes a failed fetch from an empty tree and retries', async () => {
  api.setScenario({ failure: 'network' })
  showResources()
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(screen.queryByText('No resources')).toBeNull()
  api.setScenario({ empty: true })
  fireEvent.click(retry)
  expect(await screen.findByText('No resources')).toBeVisible()
})

it('keeps the draft after a rejected removal, then separates shared and private trees', async () => {
  showResources()
  fireEvent.click(
    await screen.findByRole('button', { name: 'Resource hierarchy settings' }),
  )
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click(dialog.getByRole('button', { name: 'Remove level 3' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Save' }))
  expect(await dialog.findByRole('alert')).toHaveTextContent('Change the type')
  fireEvent.change(dialog.getByLabelText('Removing a level with resources'), {
    target: { value: 'keep' },
  })
  fireEvent.change(dialog.getByLabelText('Resource tree'), {
    target: { value: 'separate' },
  })
  fireEvent.click(dialog.getByRole('button', { name: 'Add level' }))
  const save = dialog.getByRole('button', { name: 'Save' })
  expect(save).toBeDisabled()
  fireEvent.change(dialog.getByLabelText(/Level 5 \(Japanese\)/), {
    target: { value: '担当' },
  })
  fireEvent.click(dialog.getByRole('button', { name: 'Move level 5 up' }))
  fireEvent.click(save)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.queryByRole('button', { name: 'Team 1' })).toBeNull()
  fireEvent.change(screen.getByLabelText('Resource tree location'), {
    target: { value: 'project-1' },
  })
  expect(screen.getByRole('button', { name: 'Team 1' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Team 2' })).toBeNull()
  expect(screen.getByRole('list')).toHaveTextContent('Group')
})
