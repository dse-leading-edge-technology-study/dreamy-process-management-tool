import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { problem } from '../../shared/api/errors'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import ApprovalsPage from './ApprovalsPage'
import { formatPreferenceDateTime } from '../../shared/lib/dateOnly'
import { ProposalDetails } from '../../features/governance/ProposalDetails'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace(messages.namespace, messages)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
it('shows names for excluded processes even when they have no diff', async () => {
  await api.savePreferences({ ...(await api.getPreferences()), locale: 'en' })
  const project = await api.get('projects', 'project-1')
  const excluded = await api.get('processes', 'process-1-2')
  const proposal = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move schedule',
    edits: [2, 3].map((id) => ({
      processId: `process-1-${id}`,
      startDate: '2026-12-01',
      endDate: '2026-12-04',
    })),
  })
  expect(proposal.exclusions).toContainEqual({
    entityId: excluded.id,
    reason: 'fixed',
  })
  const list = vi.spyOn(api, 'list')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails proposal={proposal} />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(
    await screen.findByText(`${excluded.names.en || excluded.name}: Fixed`),
  ).toBeVisible()
  expect(list).toHaveBeenCalledWith(
    'processes',
    expect.objectContaining({
      projectId: project.id,
      includeDeleted: true,
      conjunction: 'or',
      conditions: proposal.exclusions.map(({ entityId }) => ({
        field: 'id',
        operator: 'eq',
        value: entityId,
      })),
    }),
    expect.any(AbortSignal),
  )
})
it('does not request processes when there are no exclusions', async () => {
  const project = await api.get('projects', 'project-1')
  const proposal = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move schedule',
    edits: [],
  })
  const list = vi.spyOn(api, 'list')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails proposal={{ ...proposal, exclusions: [] }} />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  await screen.findByText('Move schedule')
  expect(
    list.mock.calls.filter(([resource]) => resource === 'processes'),
  ).toHaveLength(0)
})
it('loads multiple excluded processes including deleted ones in a filtered request', async () => {
  await api.savePreferences({ ...(await api.getPreferences()), locale: 'en' })
  const project = await api.get('projects', 'project-1')
  const first = await api.get('processes', 'process-1-2')
  const deleted = await api.get('processes', 'process-1-3')
  const proposal = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move schedule',
    edits: [],
  })
  await api.delete('processes', deleted.id, deleted.version)
  const list = vi.spyOn(api, 'list')
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails
            proposal={{
              ...proposal,
              exclusions: [first, deleted].map(({ id }) => ({
                entityId: id,
                reason: 'fixed',
              })),
            }}
          />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  expect(
    await screen.findByText(`${first.names.en || first.name}: Fixed`),
  ).toBeVisible()
  expect(
    await screen.findByText(`${deleted.names.en || deleted.name}: Fixed`),
  ).toBeVisible()
  const calls = list.mock.calls.filter(([resource]) => resource === 'processes')
  expect(calls).toHaveLength(1)
  expect(calls[0][1]).toMatchObject({
    conjunction: 'or',
    includeDeleted: true,
    conditions: [first, deleted].map(({ id }) => ({
      field: 'id',
      operator: 'eq',
      value: id,
    })),
  })
})
it('keeps the unnamed fallback when loading excluded processes fails', async () => {
  const project = await api.get('projects', 'project-1')
  const proposal = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move schedule',
    edits: [],
  })
  const list = vi.spyOn(api, 'list').mockRejectedValue(new Error('unavailable'))
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter>
          <ProposalDetails
            proposal={{
              ...proposal,
              exclusions: [{ entityId: 'missing-process', reason: 'fixed' }],
            }}
          />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(list).toHaveBeenCalled())
  expect(await screen.findByText(/missing-process.*Fixed/)).toBeVisible()
})
it.each([
  ['actual-release', 'Actuals protection release'],
  ['draft-promotion', 'Draft promotion'],
])(
  'filters newly supported %s requests through the typed API',
  async (kind, label) => {
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/approvals']}>
            <ApprovalsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Type/ }))
    await user.click(await screen.findByRole('option', { name: label }))
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'changes',
        expect.objectContaining({
          conditions: [{ field: 'kind', operator: 'eq', value: kind }],
        }),
        expect.any(AbortSignal),
      ),
    )
  },
)
async function openProposal() {
  const project = await api.get('projects', 'project-1')
  const preview = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    reason: 'Move schedule',
    edits: [
      {
        processId: 'process-1-3',
        startDate: '2026-12-01',
        endDate: '2026-12-04',
      },
    ],
  })
  const pending = await api.submitChange({
    previewId: preview.id,
    reason: 'Move schedule',
    idempotencyKey: crypto.randomUUID(),
  })
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[`/approvals?proposal=${pending.id}`]}>
          <ApprovalsPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  await screen.findByRole('textbox', { name: 'Decision reason' })
  return pending
}
it('requires the configured return reason and returns without changing canonical dates', async () => {
  const original = await api.get('processes', 'process-1-3')
  const proposal = await openProposal()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Return' }))
  expect(await screen.findByText('Enter a reason')).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveFocus()
  await user.type(
    screen.getByRole('textbox', { name: 'Decision reason' }),
    'Revise the plan',
  )
  await user.click(screen.getByRole('button', { name: 'Return' }))
  const buttons = await screen.findAllByRole('button', { name: 'Return' })
  await user.click(buttons[buttons.length - 1])
  await waitFor(async () =>
    expect((await api.get('changes', proposal.id)).status).toBe('returned'),
  )
  expect((await api.get('processes', original.id)).startDate).toBe(
    original.startDate,
  )
})
it('shows an invalidated dependency at the decision buttons and permits a return', async () => {
  await openProposal()
  vi.spyOn(api, 'decideChange').mockRejectedValueOnce(
    problem(409, 'schedule-invalid-process', { process: ['Assembly'] }),
  )
  const user = userEvent.setup()
  await user.type(
    screen.getByRole('textbox', { name: 'Decision reason' }),
    'Reviewed',
  )
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  const buttons = await screen.findAllByRole('button', { name: 'Approve' })
  await user.click(buttons[buttons.length - 1])
  expect(
    await screen.findByText(
      'The current plan conflicts with “Assembly”. Check its references and return the proposal for revision.',
    ),
  ).toBeVisible()
  expect(screen.getByRole('button', { name: 'Return' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
})

it('keeps stale approval details and reason visible and offers reload without changing canonical values', async () => {
  const original = await api.get('processes', 'process-1-3')
  const proposal = await openProposal()
  await api.update('processes', original.id, {
    version: original.version,
    description: 'Concurrent update',
  })
  const user = userEvent.setup()
  await user.type(
    screen.getByRole('textbox', { name: 'Decision reason' }),
    'Accepted after review',
  )
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  const buttons = await screen.findAllByRole('button', { name: 'Approve' })
  await user.click(buttons[buttons.length - 1])
  expect(
    await screen.findByText(
      `Cannot approve because “${original.name}” changed. Return the proposal for revision.`,
    ),
  ).toBeVisible()
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveValue(
    'Accepted after review',
  )
  expect((await api.get('changes', proposal.id)).status).toBe('pending')
  await user.click(screen.getByRole('button', { name: 'Return' }))
  const returns = await screen.findAllByRole('button', { name: 'Return' })
  await user.click(returns[returns.length - 1])
  await waitFor(async () =>
    expect((await api.get('changes', proposal.id)).status).toBe('returned'),
  )
  expect((await api.get('processes', original.id)).startDate).toBe(
    original.startDate,
  )
})

it('uses request reason and API user names, localized fields, and exact process detail links', async () => {
  const proposal = await openProposal()
  const session = await api.getSession()
  expect(
    await screen.findByRole('button', { name: 'Move schedule', hidden: true }),
  ).toBeInTheDocument()
  expect(await screen.findAllByText(session.user!.name)).not.toHaveLength(0)
  expect(await screen.findByRole('cell', { name: 'Start date' })).toBeVisible()
  const process = await api.get('processes', 'process-1-3')
  // The target shows the process name without its internal id (#93).
  const [target] = screen.getAllByRole('link', { name: process.name })
  expect(screen.queryByText(/process-1-3/)).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Target' })).not.toBeInTheDocument()
  expect(target).toHaveAttribute(
    'href',
    '/projects/project-1/processes/process-1-3',
  )
  expect(
    screen.queryByRole('button', { name: proposal.id, hidden: true }),
  ).not.toBeInTheDocument()
})
it('renders actual proposal timestamps using saved date, time and timezone preferences', async () => {
  const preferences = await api.savePreferences({
    ...(await api.getPreferences()),
    locale: 'en',
    dateFormat: 'dd/MM/yyyy',
    timeFormat: 'h:mm a',
    timeZone: 'UTC',
  })
  const proposal = await openProposal()
  const formatted = formatPreferenceDateTime(proposal.updatedAt, {
    ...preferences,
    locale: 'en-US',
  })
  expect(await screen.findAllByText(formatted)).not.toHaveLength(0)
})

async function returnedSchedule() {
  const original = await api.get('processes', 'process-1-5')
  const project = await api.get('projects', original.projectId)
  const preview = await api.previewChange({
    projectId: project.id,
    baseVersion: project.version,
    edits: [
      {
        processId: original.id,
        startDate: '2026-11-20',
        endDate: '2026-11-23',
      },
    ],
    reason: 'Original schedule',
  })
  const pending = await api.submitChange({
    previewId: preview.id,
    reason: 'Original schedule',
    idempotencyKey: crypto.randomUUID(),
  })
  return api.decideChange({
    changeId: pending.id,
    version: pending.version,
    decision: 'return',
    reason: 'Move by three days',
  })
}
function renderApprovals(path = '/approvals') {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[path]}>
          <ApprovalsPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}
it('finds a returned request from an empty inbox and opens the same schedule with the proposed shift', async () => {
  const original = await returnedSchedule()
  const user = userEvent.setup()
  renderApprovals()
  const link = await screen.findByRole('link', {
    name: 'My returned requests (1)',
  })
  expect(link).toHaveAttribute(
    'href',
    `/approvals?status=myReturns&proposal=${original.id}`,
  )
  expect(
    screen.queryByRole('button', { name: original.reason }),
  ).not.toBeInTheDocument()
  await user.click(link)
  expect(await screen.findByText('Move by three days')).toBeVisible()
  expect(await screen.findByText('2026-11-18 – 2026-11-21')).toBeVisible()
  await user.click(
    screen.getByRole('button', { name: 'Revise and resubmit schedule' }),
  )
  const days = await screen.findByRole('spinbutton', { name: 'Days to move' })
  expect(days).toHaveValue(2)
  expect((await api.get('processes', 'process-1-5')).startDate).toBe(
    '2026-11-18',
  )
  expect(await api.get('changes', original.id)).toMatchObject({
    status: 'returned',
    decisionReason: 'Move by three days',
  })
})
it('only offers resubmission for the requester and checks current scheduling permissions', async () => {
  const original = await returnedSchedule()
  const path = `/approvals?proposal=${original.id}`
  const session = await api.getSession()
  const getSession = vi.spyOn(api, 'getSession').mockResolvedValue({
    ...session,
    user: { ...session.user!, id: 'someone-else' },
  })
  renderApprovals(path)
  await screen.findByText('Move by three days')
  expect(screen.queryByText('My returned requests (1)')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Revise and resubmit schedule' }),
  ).not.toBeInTheDocument()
  cleanup()
  getSession.mockRestore()
  api.setScenario({ roles: ['guest'] })
  renderApprovals(path)
  expect(
    await screen.findByRole('button', { name: 'Revise and resubmit schedule' }),
  ).toBeDisabled()
})
