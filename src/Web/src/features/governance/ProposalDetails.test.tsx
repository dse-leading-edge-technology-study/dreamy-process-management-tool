import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ApiProvider, type Change } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { ProposalDetails } from './ProposalDetails'
import { approvalRows } from './approvalRows'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})

function show(proposal: Change) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails proposal={proposal} />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

async function resourceProposal(changes: Record<string, number>) {
  const master = await api.get('masters', 'resource-3')
  const definition = (await api.getMasterDefinitions()).find(
    (item) => item.kind === 'resource',
  )!
  const input = { ...master.values, ...changes }
  const draft = await api.update('masters', master.id, {
    version: master.version,
    values: input,
    schema: definition.fields,
  })
  const trial = await api.trialMaster(master.id, draft.version, input)
  return api.requestMasterPublication({
    masterId: master.id,
    version: draft.version,
    trialId: trial.id,
    reason: 'Adjust capacity',
    idempotencyKey: crypto.randomUUID(),
  })
}

it('compares effective capacity once before and after approval without exposing draft metadata', async () => {
  const pending = await resourceProposal({ capacity: 8 })
  const original = structuredClone(pending)
  const assertCapacity = (proposal: Change) => {
    const view = show(proposal)
    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows).toHaveLength(2)
    expect(
      within(rows[1])
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['作業班 3', '有効工数', '未設定', '8 h'])
    view.unmount()
  }
  assertCapacity(pending)
  expect(pending).toEqual(original)
  expect((await api.get('resources', 'resource-3')).capacity).toBeNull()
  await api.decideChange({
    changeId: pending.id,
    version: pending.version,
    decision: 'approve',
    reason: 'Verified',
  })
  assertCapacity(await api.get('changes', pending.id))
  expect((await api.get('resources', 'resource-3')).capacity).toBe(8)
})

it('retains master-only settings together with the effective resource changes, including zero', async () => {
  const pending = await resourceProposal({
    capacity: 0,
    utilization: 80,
    parallelism: 2,
  })
  const rows = approvalRows(pending, 'ja')
  expect(rows.map((row) => [row.field, row.after])).toEqual([
    ['values.parallelism', 2],
    ['values.utilization', 80],
    ['capacity', 0],
  ])
})
