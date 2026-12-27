import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import { processes } from '../../pages/processes/messages'
import { processDetail } from '../../pages/process-detail/messages'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from './process.test.fixture'
import { ProcessEditor } from './ProcessEditor'

let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  registerNamespace('processes', processes)
  registerNamespace('processDetail', processDetail)
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
async function choose(label: string, value: string) {
  await userEvent.click(
    screen.getByRole('button', { name: new RegExp(`${label}$`) }),
  )
  await userEvent.click(await screen.findByRole('option', { name: value }))
}

describe('metadata-driven process editing', () => {
  it(
    'validates numeric bounds, saves typed attributes and assignments after a network failure without altering planned dates',
    { timeout: 15_000 },
    async () => {
      const metadata = await publishTestAttributes(api)
      const record = await api.get('processes', 'process-1-5')
      const saved = vi.fn()
      renderProcessTest(
        api,
        <ProcessEditor
          projectId={record.projectId}
          process={record}
          onClose={vi.fn()}
          onSaved={saved}
        />,
      )
      await screen.findByRole('button', { name: /Process type/ })
      const name = screen.getByLabelText(/Process name/, { selector: 'input' })
      await userEvent.clear(name)
      await userEvent.type(name, 'Equipment inspection')
      const progress = screen.getByLabelText('Progress (%)', {
        selector: 'input',
      })
      fireEvent.change(progress, { target: { value: '101' } })
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(
        await screen.findByText(i18n.t('processDetail:invalidRange')),
      ).toBeVisible()
      expect(saved).not.toHaveBeenCalled()
      fireEvent.change(progress, { target: { value: '45' } })
      fireEvent.change(
        screen.getByLabelText('Planned effort', { selector: 'input' }),
        { target: { value: '' } },
      )
      fireEvent.change(
        screen.getByLabelText('Description', { selector: 'textarea' }),
        { target: { value: 'Equipment inspected before assembly' } },
      )
      await choose(
        'Process type',
        metadata.processTypes.find((type) => type.id === record.typeCode)!.names
          .en,
      )
      await choose('Parent process', 'None')
      await choose('Status', 'Blocked')
      await choose('Owner', 'None')
      const assignments = within(
        screen.getByRole('group', { name: 'Assignees' }),
      )
      const assignee = assignments.getByRole('checkbox', {
        name: (metadata.assignees ?? [])[0].names.en,
      })
      await userEvent.click(assignee)
      await userEvent.click(assignee)
      const resources = (
        await api.list('resources', { projectId: record.projectId })
      ).items
      const resource = resources.find(
        (resource) => !record.resourceIds.includes(resource.id),
      )!
      const resourceBox = within(
        screen.getByRole('group', { name: 'Resource assignments' }),
      ).getByRole('checkbox', { name: resource.names.en })
      await userEvent.click(resourceBox)
      await userEvent.click(resourceBox)
      await userEvent.click(resourceBox)
      for (const key of ['fixed', 'milestone']) {
        const box = screen.getByRole('checkbox', {
          name: i18n.t(`processDetail:${key}`),
        })
        await userEvent.click(box)
        await userEvent.click(box)
      }
      fireEvent.change(
        screen.getByLabelText('Bar color', { selector: 'input[type=color]' }),
        { target: { value: '#446688' } },
      )
      await userEvent.click(
        screen.getByRole('button', { name: 'Default color' }),
      )
      await choose('Reviewed', 'Yes')
      await choose('Reviewed', 'No')
      await choose('Reviewed', 'None')
      await choose('Priority', 'Urgent')
      fireEvent.change(
        screen.getByLabelText('Inspection date', { selector: 'input' }),
        { target: { value: '2026-11-22' } },
      )
      fireEvent.change(
        screen.getByLabelText('Measurement', { selector: 'input' }),
        { target: { value: '3.25' } },
      )
      fireEvent.change(
        screen.getByLabelText('Inspection note', { selector: 'input' }),
        { target: { value: 'Inspected' } },
      )
      api.setScenario({ failure: 'network' })
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await screen.findByRole('button', { name: 'Reload current values' })
      expect(name).toHaveValue('Equipment inspection')
      expect(saved).not.toHaveBeenCalled()
      api.setScenario({})
      await userEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(saved).toHaveBeenCalled())
      const canonical = await api.get('processes', record.id)
      expect(canonical).toMatchObject({
        name: 'Equipment inspection',
        description: 'Equipment inspected before assembly',
        progress: 45,
        effort: null,
        status: 'blocked',
        responsibleId: null,
        parentId: null,
        startDate: record.startDate,
        endDate: record.endDate,
        barColor: null,
        attributes: {
          'qa-approved': null,
          'qa-select': 'urgent',
          'qa-date': '2026-11-22',
          'qa-number': 3.25,
          'qa-text': 'Inspected',
        },
      })
      expect(canonical.resourceIds).toContain(resource.id)
    },
  )

  it('rebases a locally edited name onto concurrent effort and progress changes', async () => {
    const record = await api.get('processes', 'process-1-3')
    const saved = vi.fn()
    renderProcessTest(
      api,
      <ProcessEditor
        projectId={record.projectId}
        process={record}
        onClose={vi.fn()}
        onSaved={saved}
      />,
    )
    const name = await screen.findByLabelText(/Process name/, {
      selector: 'input',
    })
    fireEvent.change(name, { target: { value: 'My name' } })
    await api.update('processes', record.id, {
      version: record.version,
      effort: 42,
      progress: 35,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    const reload = await screen.findByRole('button', {
      name: 'Reload current values',
    })
    const table = await screen.findByRole('table')
    expect(within(table).getByText('42')).toBeVisible()
    expect(within(table).getByText('35')).toBeVisible()
    await userEvent.click(reload)
    await waitFor(() => expect(reload).not.toBeInTheDocument())
    expect(name).toHaveValue('My name')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveBeenCalled())
    expect(await api.get('processes', record.id)).toMatchObject({
      name: 'My name',
      progress: 35,
      effort: 42,
    })
  })
  it('retains conflicting input until the user explicitly accepts the current value', async () => {
    const record = await api.get('processes', 'process-1-3')
    const saved = vi.fn()
    renderProcessTest(
      api,
      <ProcessEditor
        projectId={record.projectId}
        process={record}
        onClose={vi.fn()}
        onSaved={saved}
      />,
    )
    const name = await screen.findByLabelText(/Process name/, {
      selector: 'input',
    })
    const latest = await api.update('processes', record.id, {
      version: record.version,
      name: 'Concurrent inspection',
    })
    await userEvent.clear(name)
    await userEvent.type(name, 'Unsaved inspection')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    const reload = await screen.findByRole('button', {
      name: 'Reload current values',
    })
    await userEvent.click(reload)
    expect(name).toHaveValue('Unsaved inspection')
    await screen.findByRole('button', { name: /Value for Process name/ })
    await choose('Value for Process name', 'Current')
    api.setScenario({ failure: 'network' })
    await userEvent.click(reload)
    expect(name).toHaveValue('Unsaved inspection')
    api.setScenario({})
    await userEvent.click(reload)
    await waitFor(() => expect(name).toHaveValue(latest.name))
    expect(saved).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(
      screen.queryByRole('dialog', { name: 'Discard changes?' }),
    ).not.toBeInTheDocument()
  })
})
