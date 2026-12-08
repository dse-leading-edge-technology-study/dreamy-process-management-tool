import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Process } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processes } from '../../pages/processes/messages'
import { processDetail } from '../../pages/process-detail/messages'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from './process.test.fixture'
import { ProcessDetail } from './ProcessDetail'
import { Dialog } from '../../shared/ui/Dialog'

let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace('processes', processes)
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  await api.dispose()
})
function LiveDetail({ initial }: { initial: Process }) {
  const [process, setProcess] = useState(initial)
  return (
    <ProcessDetail process={process} onClose={vi.fn()} onChanged={setProcess} />
  )
}

describe('detail lifecycle and duplication', () => {
  it('uses the saved progress display settings in the detail', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      locale: 'en',
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    const record = await api.get('processes', 'process-1-2')
    renderProcessTest(api, <ProcessDetail process={record} onClose={vi.fn()} />)
    const progress = await screen.findByText('Progress (%)', { selector: 'dt' })
    await waitFor(() =>
      expect(progress.nextElementSibling).toHaveTextContent(
        `${record.progress.toFixed(2)}%`,
      ),
    )
  })
  it('displays typed published values, saved date formatting and unassigned fields without exposing storage codes', async () => {
    await publishTestAttributes(api)
    const preferences = await api.getPreferences()
    await api.savePreferences({ ...preferences, dateFormat: 'dd/MM/yyyy' })
    const original = await api.get('processes', 'process-1-5')
    const record = await api.update('processes', original.id, {
      version: original.version,
      effort: null,
      assigneeIds: [],
      resourceIds: [],
      responsibleId: null,
      actualStartDate: '2026-11-17',
      actualEndDate: '2026-11-19',
      dueDate: '2026-11-27',
      attributes: {
        ...original.attributes,
        'qa-approved': false,
        'qa-date': '2026-11-18',
        'qa-number': 0,
        'qa-select': 'urgent',
      },
    })
    renderProcessTest(api, <ProcessDetail process={record} onClose={vi.fn()} />)
    const reviewed = await screen.findByText('Reviewed', { selector: 'dt' })
    await waitFor(() =>
      expect(reviewed.nextElementSibling).toHaveTextContent('No'),
    )
    expect(
      screen.getByText('Priority', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('Urgent')
    expect(
      screen.getByText('Inspection date', { selector: 'dt' })
        .nextElementSibling,
    ).toHaveTextContent('18/11/2026')
    expect(
      screen.getByText('Measurement', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('0')
    expect(
      screen.getByText('Due date', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('27/11/2026')
    expect(
      screen.getByText('Assignees', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('None')
    expect(
      screen.getByText('Resource assignments', { selector: 'dt' })
        .nextElementSibling,
    ).toHaveTextContent('None')
  })

  it('validates a duplicate name and copies a complete hierarchy with selected scope and reference-date offset', async () => {
    const record = await api.get('processes', 'process-1-1')
    const originals = (await api.list('processes', { projectId: 'project-1' }))
      .items
    const duplicate = vi.spyOn(api, 'duplicateProcess')
    const changed = vi.fn()
    renderProcessTest(
      api,
      <ProcessDetail process={record} onClose={vi.fn()} onChanged={changed} />,
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Duplicate' }),
    )
    const dialog = within(
      screen.getByRole('dialog', { name: 'Duplication scope' }),
    )
    const name = dialog.getByLabelText(/Process name/, { selector: 'input' })
    await userEvent.clear(name)
    await userEvent.click(dialog.getByRole('button', { name: 'Duplicate' }))
    expect(await dialog.findByText('Enter a value')).toBeVisible()
    await userEvent.type(name, 'Inspection batch')
    const projects = (await api.list('projects')).items
    await userEvent.click(
      dialog.getByRole('button', { name: /Destination project$/ }),
    )
    await userEvent.click(
      await screen.findByRole('option', { name: projects[1].names.en }),
    )
    await userEvent.click(
      dialog.getByRole('button', { name: /Destination project$/ }),
    )
    await userEvent.click(
      await screen.findByRole('option', { name: projects[0].names.en }),
    )
    fireEvent.change(dialog.getByLabelText('Reference date'), {
      target: { value: '2026-12-01' },
    })
    await userEvent.type(dialog.getByLabelText('Order number'), 'ORDER-11')
    await userEvent.type(
      dialog.getByLabelText('Production number'),
      'PRODUCTION-11',
    )
    for (const label of [
      'Include descendants',
      'Dependencies',
      'Resources',
      'Document links',
      'Comments',
    ]) {
      await userEvent.click(dialog.getByRole('checkbox', { name: label }))
    }
    await userEvent.click(dialog.getByRole('checkbox', { name: 'Actuals' }))
    await userEvent.click(dialog.getByRole('checkbox', { name: 'Actuals' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Duplicate' }))
    await waitFor(() => expect(changed).toHaveBeenCalled())
    const copy: Process = changed.mock.calls[0][0]
    expect(copy.name).toBe('Inspection batch')
    expect(copy.startDate).toBe('2026-12-01')
    expect(copy.actualStartDate).toBeNull()
    const all = (await api.list('processes', { projectId: 'project-1' })).items
    expect(all.length).toBe(originals.length * 2)
    const descendants = all.filter((process) => process.parentId === copy.id)
    expect(descendants.length).toBe(
      originals.filter((process) => process.parentId === record.id).length,
    )
    expect(
      descendants.every(
        (process) => !originals.some((original) => original.id === process.id),
      ),
    ).toBe(true)
    expect(duplicate).toHaveBeenCalledWith(
      expect.objectContaining({
        targetProjectId: record.projectId,
        includeChildren: true,
        copyActuals: false,
        orderNumber: 'ORDER-11',
        productionNumber: 'PRODUCTION-11',
      }),
    )
  })

  it('keeps failed duplication values, continues after dirty cancellation, and discards without creating a copy', async () => {
    const record = await api.get('processes', 'process-1-5')
    renderProcessTest(api, <ProcessDetail process={record} onClose={vi.fn()} />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Duplicate' }),
    )
    const dialog = within(
      screen.getByRole('dialog', { name: 'Duplication scope' }),
    )
    const name = dialog.getByLabelText(/Process name/, { selector: 'input' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Local duplicate')
    api.setScenario({ failure: 'network' })
    await userEvent.click(dialog.getByRole('button', { name: 'Duplicate' }))
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: 'Duplicate' })).toBeEnabled(),
    )
    expect(name).toHaveValue('Local duplicate')
    api.setScenario({})
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(name).toHaveValue('Local duplicate')
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(
      screen.queryByRole('dialog', { name: 'Duplication scope' }),
    ).not.toBeInTheDocument()
    expect(
      (await api.list('processes', { projectId: record.projectId })).items,
    ).toHaveLength(5)
  })

  it('returns focus to the summary promptly after deleting inside a parent dialog that stays open', async () => {
    const leaf = await api.get('processes', 'process-1-5')
    renderProcessTest(
      api,
      <Dialog open title="Parent" onClose={vi.fn()}>
        <LiveDetail initial={leaf} />
      </Dialog>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(
      within(
        screen.getByRole('dialog', { name: 'Delete this process?' }),
      ).getByRole('button', { name: 'Delete' }),
    )
    await waitFor(
      () =>
        expect(
          screen.queryByRole('dialog', { name: 'Delete this process?' }),
        ).toBeNull(),
      { timeout: 1000 },
    )
    expect(screen.getByRole('dialog', { name: 'Parent' })).toBeVisible()
    await waitFor(
      () =>
        expect(document.activeElement).toBe(
          document.querySelector('[role="region"][tabindex="-1"]'),
        ),
      { timeout: 500 },
    )
  })

  it('warns about children before deletion and restores a deleted leaf with live actor/version history', async () => {
    const root = await api.get('processes', 'process-1-1')
    const rendered = renderProcessTest(
      api,
      <ProcessDetail process={root} onClose={vi.fn()} />,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const warning = within(
      screen.getByRole('dialog', { name: 'Delete this process?' }),
    )
    expect(
      await warning.findByText('There are 4 child processes.'),
    ).toBeVisible()
    await userEvent.click(warning.getByRole('button', { name: 'Cancel' }))
    expect((await api.get('processes', root.id)).deletedAt).toBeNull()
    rendered.unmount()
    const leaf = await api.get('processes', 'process-1-5')
    renderProcessTest(api, <LiveDetail initial={leaf} />)
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change history' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await userEvent.click(
      within(
        screen.getByRole('dialog', { name: 'Delete this process?' }),
      ).getByRole('button', { name: 'Delete' }),
    )
    expect(await screen.findByRole('cell', { name: 'Delete' })).toBeVisible()
    await waitFor(() =>
      expect(document.activeElement).toBe(
        document.querySelector('[role="region"][tabindex="-1"]'),
      ),
    )
    expect(
      (
        await api.list('processes', {
          projectId: leaf.projectId,
          includeDeleted: true,
        })
      ).items.find((process) => process.id === leaf.id)?.deletedAt,
    ).not.toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }))
    await userEvent.click(
      within(
        screen.getByRole('dialog', { name: 'Restore this process?' }),
      ).getByRole('button', { name: 'Restore' }),
    )
    expect(await screen.findByRole('cell', { name: 'Restore' })).toBeVisible()
    await waitFor(() =>
      expect(document.activeElement).toBe(
        document.querySelector('[role="region"][tabindex="-1"]'),
      ),
    )
    const restored = await api.get('processes', leaf.id)
    expect(restored.deletedAt).toBeNull()
    expect(restored.version).toBeGreaterThan(leaf.version)
    expect(await api.getProcessHistory(leaf.id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: 'delete',
          actorName: expect.any(String),
        }),
        expect.objectContaining({
          action: 'restore',
          version: restored.version,
        }),
      ]),
    )
  })
})

describe('process detail reference states', () => {
  it('shows loading until metadata, parent process, and resources finish loading', async () => {
    const process = await api.get('processes', 'process-1-3')
    const metadata = await api.getProcessMetadata(process.projectId)
    const processList = api.list.bind(api)
    const getMetadata = api.getProcessMetadata.bind(api)
    let releaseMetadata!: () => void
    let releaseProcesses!: () => void
    let releaseResources!: () => void
    const metadataGate = new Promise<void>((resolve) => {
      releaseMetadata = resolve
    })
    const processesGate = new Promise<void>((resolve) => {
      releaseProcesses = resolve
    })
    const resourcesGate = new Promise<void>((resolve) => {
      releaseResources = resolve
    })
    vi.spyOn(api, 'getProcessMetadata').mockImplementation(
      async (projectId) => {
        await metadataGate
        return getMetadata(projectId)
      },
    )
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, filters, signal) => {
        if (
          resource === 'processes' &&
          filters?.includeDeleted &&
          filters.projectId === process.projectId
        )
          await processesGate
        if (
          resource === 'resources' &&
          filters?.projectId === process.projectId
        )
          await resourcesGate
        return processList(resource, filters, signal)
      },
    )

    renderProcessTest(
      api,
      <ProcessDetail process={process} onClose={vi.fn()} />,
    )
    const field = (label: string) =>
      screen.getByText(label, { selector: 'dt' }).nextElementSibling!
    await waitFor(() => {
      expect(field('Process type')).toHaveTextContent('Loading')
      expect(field('Parent process')).toHaveTextContent('Loading')
      expect(field('Assignees')).toHaveTextContent('Loading')
      expect(field('Resource assignments')).toHaveTextContent('Loading')
    })
    expect(field('Process type')).not.toHaveTextContent('None')
    expect(field('Parent process')).not.toHaveTextContent('None')
    expect(field('Assignees')).not.toHaveTextContent('Unavailable target')
    expect(field('Resource assignments')).not.toHaveTextContent(
      'Unavailable target',
    )

    releaseMetadata()
    releaseProcesses()
    releaseResources()

    const type = metadata.processTypes.find(
      (candidate) => candidate.id === process.typeCode,
    )!
    const parent = (
      await processList('processes', {
        projectId: process.projectId,
        includeDeleted: true,
      })
    ).items.find((candidate) => candidate.id === process.parentId)!
    const assignee = metadata.assignees!.find(
      (candidate) => candidate.id === process.assigneeIds[0],
    )!
    const resource = (
      await processList('resources', { projectId: process.projectId })
    ).items.find((candidate) => candidate.id === process.resourceIds[0])!
    await waitFor(() => {
      expect(field('Process type')).toHaveTextContent(
        type.names.en || type.names.ja,
      )
      expect(field('Parent process')).toHaveTextContent(parent.name)
      expect(field('Assignees')).toHaveTextContent(
        assignee.names.en || assignee.names.ja,
      )
      expect(field('Resource assignments')).toHaveTextContent(
        resource.names.en || resource.names.ja,
      )
    })
  })

  it('shows and retries metadata failures even when there are no reference IDs', async () => {
    const process = await api.get('processes', 'process-1-3')
    const getMetadata = api.getProcessMetadata.bind(api)
    const withoutReferences: Process = {
      ...process,
      typeCode: '',
      assigneeIds: [],
      responsibleId: null,
    }
    let shouldFail = true
    vi.spyOn(api, 'getProcessMetadata').mockImplementation(
      async (projectId) => {
        if (shouldFail) throw new Error('metadata unavailable')
        return getMetadata(projectId)
      },
    )

    renderProcessTest(
      api,
      <ProcessDetail process={withoutReferences} onClose={vi.fn()} />,
    )
    const errorDescription = await screen.findByText(
      'Process reference data could not be loaded. Retry to try again.',
    )
    const alert = errorDescription.closest<HTMLElement>('[role="alert"]')
    expect(alert).not.toBeNull()
    expect(
      screen.getByText('Process type', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('None')
    expect(
      screen.getByText('Assignees', { selector: 'dt' }).nextElementSibling,
    ).toHaveTextContent('None')

    shouldFail = false
    await userEvent.click(within(alert!).getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    expect(
      screen.getByRole('region', { name: `${process.code} ${process.name}` }),
    ).toBeInTheDocument()
  })

  it('shows reference errors and retries failed metadata, parent, and resource requests in place', async () => {
    const process = await api.get('processes', 'process-1-3')
    const processList = api.list.bind(api)
    const getMetadata = api.getProcessMetadata.bind(api)
    let shouldFail = true
    vi.spyOn(api, 'getProcessMetadata').mockImplementation(
      async (projectId) => {
        if (shouldFail) throw new Error('metadata unavailable')
        return getMetadata(projectId)
      },
    )
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, filters, signal) => {
        if (
          resource === 'processes' &&
          filters?.includeDeleted &&
          filters.projectId === process.projectId &&
          shouldFail
        )
          throw new Error('parent process unavailable')
        if (
          resource === 'resources' &&
          filters?.projectId === process.projectId &&
          shouldFail
        )
          throw new Error('resources unavailable')
        return processList(resource, filters, signal)
      },
    )

    renderProcessTest(
      api,
      <ProcessDetail process={process} onClose={vi.fn()} />,
    )
    const field = (label: string) =>
      screen.getByText(label, { selector: 'dt' }).nextElementSibling!
    await waitFor(() => {
      expect(field('Process type')).toHaveTextContent('Unable to load')
      expect(field('Parent process')).toHaveTextContent('Unable to load')
      expect(field('Assignees')).toHaveTextContent('Unable to load')
      expect(field('Resource assignments')).toHaveTextContent('Unable to load')
    })
    expect(field('Process type')).not.toHaveTextContent('None')
    expect(field('Parent process')).not.toHaveTextContent('None')
    expect(field('Assignees')).not.toHaveTextContent('Unavailable target')
    expect(field('Resource assignments')).not.toHaveTextContent(
      'Unavailable target',
    )

    shouldFail = false
    const errorDescription = screen.getByText(
      'Process reference data could not be loaded. Retry to try again.',
    )
    await userEvent.click(
      within(
        errorDescription.closest<HTMLElement>('[role="alert"]')!,
      ).getByRole('button', {
        name: 'Retry',
      }),
    )
    const metadata = await getMetadata(process.projectId)
    const type = metadata.processTypes.find(
      (candidate) => candidate.id === process.typeCode,
    )!
    const parent = (
      await processList('processes', {
        projectId: process.projectId,
        includeDeleted: true,
      })
    ).items.find((candidate) => candidate.id === process.parentId)!
    const assignee = metadata.assignees!.find(
      (candidate) => candidate.id === process.assigneeIds[0],
    )!
    const resource = (
      await processList('resources', { projectId: process.projectId })
    ).items.find((candidate) => candidate.id === process.resourceIds[0])!
    await waitFor(() => {
      expect(field('Process type')).toHaveTextContent(
        type.names.en || type.names.ja,
      )
      expect(field('Parent process')).toHaveTextContent(parent.name)
      expect(field('Assignees')).toHaveTextContent(
        assignee.names.en || assignee.names.ja,
      )
      expect(field('Resource assignments')).toHaveTextContent(
        resource.names.en || resource.names.ja,
      )
      expect(
        screen.queryByText(
          'Process reference data could not be loaded. Retry to try again.',
        ),
      ).not.toBeInTheDocument()
    })
    expect(
      screen.getByRole('region', { name: `${process.code} ${process.name}` }),
    ).toBeInTheDocument()
  })
})
