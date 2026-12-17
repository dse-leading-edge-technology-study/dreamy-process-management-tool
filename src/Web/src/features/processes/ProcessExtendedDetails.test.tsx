import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import ProcessDetailPage from '../../pages/process-detail/ProcessDetailPage'
import { ProcessDocumentsContext } from './ProcessDetail'
import { DocumentsPanel } from '../documents/DocumentsPanel'

let api: ReturnType<typeof createStubApi>
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
function setup(documents = false, processId = 'process-1-3') {
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <ApiProvider api={api}>
        <ProcessDocumentsContext.Provider
          value={documents ? (props) => <DocumentsPanel {...props} /> : null}
        >
          <MemoryRouter
            initialEntries={[`/projects/project-1/processes/${processId}`]}
          >
            <Routes>
              <Route
                path="/projects/:id/processes/:processId"
                element={<ProcessDetailPage />}
              />
            </Routes>
          </MemoryRouter>
        </ProcessDocumentsContext.Provider>
      </ApiProvider>
    </QueryClientProvider>,
  )
}
async function select(label: string, option: string) {
  await userEvent.click(
    screen.getByLabelText(label, { exact: false, selector: 'button' }),
  )
  await userEvent.click(await screen.findByRole('option', { name: option }))
}
function fill(label: string, value: string) {
  fireEvent.change(
    screen.getByLabelText(label, { exact: false, selector: 'input' }),
    {
      target: { value },
    },
  )
}
describe('extended process detail contracts', () => {
  it('refreshes an unknown actual-release preview only after checking a missing receipt', async () => {
    setup(false, 'process-1-1')
    const request = await screen.findByRole('button', {
      name: 'Request actuals / fixed release',
    })
    await waitFor(() => expect(request).toBeEnabled())
    await userEvent.click(request)
    await userEvent.type(
      screen.getByLabelText(/Reason for change/),
      'Authorized correction',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    const submit = screen.getByRole('button', { name: 'Submit for approval' })
    await waitFor(() => expect(submit).toBeEnabled())
    api.setScenario({ failure: 'unknown' })
    await userEvent.click(submit)
    const receipt = await screen.findByRole('button', { name: 'Check receipt' })
    expect(
      screen.getByRole('button', { name: 'Refresh preview' }),
    ).toBeDisabled()
    api.setScenario({})
    await userEvent.click(receipt)
    await screen.findByText(i18n.t('processDetail:notReceived'))
    const refresh = screen.getByRole('button', { name: 'Refresh preview' })
    expect(refresh).toBeEnabled()
    await userEvent.click(refresh)
    await waitFor(() => expect(submit).toBeEnabled())
  })
  it('returns from the real document area to the same focused process detail', async () => {
    const process = await api.get('processes', 'process-1-3')
    setup(true)
    const heading = await screen.findByRole('heading', {
      name: 'Documents / attachments',
    })
    const documents = heading.closest('section')!
    await userEvent.click(
      within(documents).getByRole('button', { name: 'Back' }),
    )
    expect(
      screen.getByRole('region', { name: `${process.code} ${process.name}` }),
    ).toHaveFocus()
    expect(
      screen.getByRole('heading', { name: 'Process details' }),
    ).toBeInTheDocument()
  })
  it('persists multiple upper baselines, removes a link, and retains rejected cycle selections', async () => {
    const process = await api.get('processes', 'process-1-3')
    const metadata = await api.getProcessMetadata(process.projectId)
    const upper = metadata.relations!.kinds.find(
      (kind) => kind.code === 'upper',
    )!
    const successor = metadata.relations!.kinds.find(
      (kind) => kind.code === 'successor',
    )!
    const baseline = (
      await api.list('versions', { projectId: process.projectId })
    ).items.find((version) => version.baseline)!
    const first = await api.get('processes', 'process-1-5')
    const second = await api.get('processes', 'process-1-4')
    const list = api.list.bind(api)
    const pagedList: typeof api.list = (resource, filters, signal) =>
      list(
        resource,
        {
          ...filters,
          ...(resource === 'processes'
            ? { projectId: filters?.projectId ?? process.projectId }
            : {}),
          limit: 2,
        },
        signal,
      )
    vi.spyOn(api, 'list').mockImplementation(pagedList)
    setup()
    for (const target of [first, second]) {
      const add = await screen.findByRole('button', {
        name: 'Add relationship',
      })
      await waitFor(() => expect(add).toBeEnabled())
      await userEvent.click(add)
      await select('Relationship type', upper.names.en || upper.names.ja)
      await select('Target process', `${target.code} ${target.name}`)
      await select('Baseline version', baseline.names.en || baseline.names.ja)
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'Add relationship' }),
        ).not.toBeInTheDocument(),
      )
    }
    expect((await api.get('processes', process.id)).relationships).toEqual(
      expect.arrayContaining(
        [first, second].map((target) =>
          expect.objectContaining({
            kind: 'upper',
            targetProcessId: target.id,
            targetVersionId: baseline.id,
          }),
        ),
      ),
    )
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Remove relationship' })[0],
    )
    await waitFor(async () =>
      expect(
        (await api.get('processes', process.id)).relationships,
      ).toHaveLength(1),
    )
    const cycleTarget = await api.get('processes', 'process-1-2')
    await userEvent.click(
      screen.getByRole('button', { name: 'Add relationship' }),
    )
    await select('Relationship type', successor.names.en || successor.names.ja)
    await select('Target process', `${cycleTarget.code} ${cycleTarget.name}`)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    expect(
      screen.getByRole('dialog', { name: 'Add relationship' }),
    ).toBeInTheDocument()
    expect(
      screen.getByLabelText('Target process', {
        exact: false,
        selector: 'button',
      }),
    ).toHaveTextContent(cycleTarget.name)
    expect((await api.get('processes', process.id)).relationships).toHaveLength(
      1,
    )
  })
  it('validates allocation dates, persists rich values, and preserves stale edit values on dirty cancel', async () => {
    const process = await api.get('processes', 'process-1-3')
    const metadata = await api.getProcessMetadata(process.projectId)
    const resource = (
      await api.list('resources', { projectId: process.projectId })
    ).items[0]
    const role = metadata.allocations!.roles.find(
      (role) => role.code === 'main',
    )!
    const label = (id: string) =>
      metadata.allocations!.fields.find((field) => field.id === id)!.names.en
    setup()
    const add = await screen.findByRole('button', {
      name: 'Resource allocations',
    })
    await waitFor(() => expect(add).toBeEnabled())
    await userEvent.click(add)
    await select(label('resourceId'), resource.names.en || resource.names.ja)
    await select(label('role'), role.names.en || role.names.ja)
    fill(label('requiredPersons'), '2')
    fill(label('requiredMachines'), '0')
    fill(label('plannedEffort'), '4')
    fill(label('allocationRate'), '25')
    fill(label('effectiveStartDate'), '2026-11-10')
    fill(label('effectiveEndDate'), '2026-11-09')
    const unit = metadata.allocations!.fields.find(
      (field) => field.id === 'unit',
    )!.options![0]
    await select(label('unit'), unit.names.en || unit.names.ja)
    const person = metadata.assignees![0]
    await userEvent.click(
      screen.getByRole('checkbox', {
        name: person.names.en || person.names.ja,
      }),
    )
    await select(label('responsibleId'), person.names.en || person.names.ja)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText(i18n.t('processes:invalidDate'))
    expect(
      (await api.get('processes', process.id)).resourceAllocations ?? [],
    ).toHaveLength(0)
    fill(label('effectiveEndDate'), '2026-11-13')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Resource allocations' }),
      ).not.toBeInTheDocument(),
    )
    const saved = await api.get('processes', process.id)
    expect(saved.resourceAllocations).toEqual([
      expect.objectContaining({
        resourceId: resource.id,
        role: 'main',
        requiredPersons: 2,
        requiredMachines: 0,
        plannedEffort: 4,
        allocationRate: 25,
        effectiveStartDate: '2026-11-10',
        effectiveEndDate: '2026-11-13',
        unit: unit.code,
        assigneeIds: [person.id],
        responsibleId: person.id,
      }),
    ])
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit resource allocation' }),
    )
    await api.update('processes', process.id, {
      version: saved.version,
      description: 'External revision',
    })
    fill(label('requiredPersons'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    expect(
      screen.getByLabelText(label('requiredPersons'), {
        exact: false,
        selector: 'input',
      }),
    ).toHaveValue(3)
    const editor = screen.getByRole('dialog', {
      name: 'Edit resource allocation',
    })
    await userEvent.click(
      within(editor).getByRole('button', { name: 'Cancel' }),
    )
    expect(
      await screen.findByRole('dialog', {
        name: i18n.t('common:discardTitle'),
      }),
    ).toBeInTheDocument()
    expect(
      (await api.get('processes', process.id)).resourceAllocations![0]
        .requiredPersons,
    ).toBe(2)
  })
  it('shows actor, saved timestamp format, field changes and delete / restore history', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'dd/MM/yyyy',
      timeZone: 'Pacific/Honolulu',
    })
    const original = await api.get('processes', 'process-1-3')
    const updated = await api.update('processes', original.id, {
      version: original.version,
      dueDate: '2026-11-27',
    })
    const deleted = await api.delete('processes', original.id, updated.version)
    await api.restore('processes', original.id, deleted.version)
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change history' }),
    )
    await screen.findByRole('columnheader', { name: 'Changed by' })
    expect(
      await screen.findByRole('cell', { name: 'Delete' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Restore' })).toBeInTheDocument()
    expect(
      screen.getByText('Due date', { selector: 'strong' }).parentElement,
    ).toHaveTextContent('27/11/2026')
    const session = await api.getSession()
    expect(
      screen.getAllByText(session.user!.name, { exact: true }).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByRole('columnheader', { name: 'Changed at' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Version' }),
    ).toBeInTheDocument()
  })
  it('requires a release preview and submits pending without clearing canonical actuals', async () => {
    const original = await api.get('processes', 'process-1-1')
    setup(false, original.id)
    const request = await screen.findByRole('button', {
      name: 'Request actuals / fixed release',
    })
    await waitFor(() => expect(request).toBeEnabled())
    await userEvent.click(request)
    expect(
      screen.getByRole('button', { name: 'Submit for approval' }),
    ).toBeDisabled()
    await userEvent.type(
      screen.getByLabelText(/Reason for change/),
      'Authorized actuals correction',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Refresh preview' }),
    )
    const submit = screen.getByRole('button', { name: 'Submit for approval' })
    await waitFor(() => expect(submit).toBeEnabled())
    await userEvent.click(submit)
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'Request actuals / fixed release',
        }),
      ).not.toBeInTheDocument(),
    )
    const changes = await api.list('changes', { projectId: original.projectId })
    expect(changes.items).toContainEqual(
      expect.objectContaining({ kind: 'actual-release', status: 'pending' }),
    )
    const canonical = await api.get('processes', original.id)
    expect(canonical.actualStartDate).toBe(original.actualStartDate)
    expect(canonical.actualEndDate).toBe(original.actualEndDate)
    expect(canonical.fixed).toBe(original.fixed)
  })
  it('lets the real document renderer own the single section heading', async () => {
    await i18n.changeLanguage('ja')
    setup(true)
    const headings = await screen.findAllByRole('heading', {
      name: '文書・添付',
    })
    expect(headings).toHaveLength(1)
  })
  it('resolves public assignee and kind names without technical icon or action labels', async () => {
    const session = await api.getSession()
    const process = await api.get('processes', 'process-1-3')
    const metadata = await api.getProcessMetadata(process.projectId)
    setup()
    const assignees = await screen.findByText('Assignees', { selector: 'dt' })
    await waitFor(() =>
      expect(assignees.nextElementSibling).toHaveTextContent(
        session.user!.name,
      ),
    )
    const kind = metadata.processTypes.find(
      (kind) => kind.id === process.typeCode,
    )
    const type = screen.getByText('Process type', {
      selector: 'dt',
    }).nextElementSibling
    expect(type?.textContent?.trim()).toBe(kind?.names.en || kind?.names.ja)
    expect(type).not.toHaveTextContent('square')
    expect(
      screen.queryByRole('columnheader', { name: 'actions' }),
    ).not.toBeInTheDocument()
  })
  it.each(['Add relationship', 'Resource allocations', 'Change history'])(
    'provides the documented %s control',
    async (name) => {
      setup()
      const button = await screen.findByRole('button', { name })
      await waitFor(() => expect(button).toBeEnabled())
    },
  )
  it('provides metadata-governed due and actual date inputs', async () => {
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit process' }),
    )
    expect(await screen.findByLabelText(/Due date/)).toHaveAttribute(
      'placeholder',
      'yyyy-MM-dd',
    )
    expect(screen.getByLabelText(/Actual start/)).toHaveAttribute(
      'placeholder',
      'yyyy-MM-dd',
    )
    expect(screen.getByLabelText(/Actual end/)).toHaveAttribute(
      'placeholder',
      'yyyy-MM-dd',
    )
  })
  it('saves authorized due and initial actual dates without changing planned dates', async () => {
    const original = await api.get('processes', 'process-1-5')
    setup(false, original.id)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit process' }),
    )
    await screen.findByLabelText(/Due date/, { selector: 'input' })
    fill('Due date', '2026-11-23')
    fill('Actual start', '2026-11-20')
    fill('Actual end', '2026-11-21')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Edit process' }),
      ).not.toBeInTheDocument(),
    )
    const saved = await api.get('processes', original.id)
    expect(saved.dueDate).toBe('2026-11-23')
    expect(saved.actualStartDate).toBe('2026-11-20')
    expect(saved.actualEndDate).toBe('2026-11-21')
    expect(saved.startDate).toBe(original.startDate)
    expect(saved.endDate).toBe(original.endDate)
  })
})
