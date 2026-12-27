import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { problem } from '../../shared/api/errors'
import { createStubApi } from '../../shared/api/stub'
import { registerNamespace, i18n } from '../../shared/i18n'
import {
  renderProcessTest,
  type ProcessTestApi,
} from '../../features/processes/process.test.fixture'
import { processDetail } from '../process-detail/messages'
import { processes } from './messages'
import { DeletedProcesses } from './DeletedProcesses'
let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace('processes', processes)
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
  for (const id of ['process-1-4', 'process-2-4']) {
    const row = await api.get('processes', id)
    await api.delete('processes', id, row.version)
  }
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
function show(canRestore = true) {
  renderProcessTest(
    api,
    <DeletedProcesses
      projectId="project-1"
      canRestore={canRestore}
      onClose={() => {}}
    />,
    '/projects/project-1/processes',
  )
}
it('keeps deleted rows separate, requires confirmation, and restores only the chosen process', async () => {
  show()
  const restore = await screen.findByRole('button', {
    name: /Restore PJ-2026-001-4/,
  })
  expect(screen.queryByText('PJ-2026-002-4')).toBeNull()
  expect(screen.queryByText('PJ-2026-001-1')).toBeNull()
  await userEvent.click(restore)
  const confirm = await screen.findByRole('dialog', {
    name: 'Restore this process?',
  })
  await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }))
  expect(restore).toBeVisible()
  await userEvent.click(restore)
  await userEvent.click(
    within(
      await screen.findByRole('dialog', { name: 'Restore this process?' }),
    ).getByRole('button', { name: 'Restore' }),
  )
  expect(await screen.findByText(/Restored/)).toBeVisible()
  expect((await api.get('processes', 'process-1-4')).deletedAt).toBeFalsy()
  await expect(api.get('processes', 'process-2-4')).rejects.toMatchObject({
    problem: { status: 404 },
  })
})
it('requires delete permission to restore a deleted row', async () => {
  const mutate = vi.spyOn(api, 'restore')
  show(false)
  const button = await screen.findByRole('button', {
    name: /Restore PJ-2026-001-4/,
  })
  expect(button).toBeDisabled()
  expect(mutate).not.toHaveBeenCalled()
})

it('names a colliding live process and keeps the deleted row when a restore fails', async () => {
  vi.spyOn(api, 'restore').mockRejectedValueOnce(
    problem(422, 'duplicate-process-code', { code: ['Other task'] }),
  )
  show()
  const open = await screen.findByRole('button', {
    name: /Restore PJ-2026-001-4/,
  })
  await userEvent.click(open)
  const confirmation = await screen.findByRole('dialog', {
    name: 'Restore this process?',
  })
  await userEvent.click(
    within(confirmation).getByRole('button', { name: 'Restore' }),
  )
  expect(await within(confirmation).findByRole('alert')).toHaveTextContent(
    'Other task',
  )
  await userEvent.click(
    within(confirmation).getByRole('button', { name: 'Cancel' }),
  )
  expect(open).toBeVisible()
})
