import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createStubApi } from '../../shared/api/stub'
import { i18n } from '../../shared/i18n'
import { SearchDrawer, type DisplaySettings } from './SearchDrawer'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from './process.test.fixture'

let api: ProcessTestApi
beforeEach(async () => {
  api = createStubApi({ databaseName: crypto.randomUUID() })
  await i18n.changeLanguage('en')
})
afterEach(async () => {
  cleanup()
  await api.dispose()
})
const settings: DisplaySettings = {
  columns: ['progress', 'effort'],
  columnWidths: { effort: 200 },
  groupBy: '',
  aggregate: 'none',
  sorts: [],
  expandedIds: [],
}
async function choose(label: string, value: string) {
  await userEvent.click(
    screen.getByLabelText(label, { selector: 'button', exact: false }),
  )
  await userEvent.click(await screen.findByRole('option', { name: value }))
}
describe('typed search and saved display views', () => {
  it('applies boolean, select and date conditions together only on apply', async () => {
    const metadata = await publishTestAttributes(api)
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      attributes: {
        ...process.attributes,
        'qa-approved': false,
        'qa-select': 'urgent',
        'qa-date': '2026-11-18',
      },
    })
    const applied = vi.fn(),
      closed = vi.fn()
    renderProcessTest(
      api,
      <SearchDrawer
        filters={{ projectId: process.projectId }}
        settings={settings}
        metadata={metadata}
        mode="list"
        onClose={closed}
        onApply={applied}
      />,
    )
    await choose('Combine conditions', 'All conditions (AND)')
    for (const [index, field] of [
      'Reviewed',
      'Priority',
      'Inspection date',
    ].entries()) {
      await userEvent.click(
        screen.getByRole('button', { name: 'Add condition' }),
      )
      await choose(`Field ${index + 1}`, field)
    }
    await choose('Value 1', 'No')
    await choose('Value 2', 'Urgent')
    fireEvent.change(screen.getByLabelText('Value 3', { selector: 'input' }), {
      target: { value: '2026-11-18' },
    })
    expect(applied).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(applied).toHaveBeenCalledOnce())
    const filters = applied.mock.calls[0][0]
    expect(
      filters.conditions.map(
        (condition: { value: unknown }) => condition.value,
      ),
    ).toEqual([false, 'urgent', '2026-11-18'])
    expect(
      (await api.list('processes', filters)).items.map((row) => row.id),
    ).toEqual([process.id])
  })
  it('validates numeric values and removes empty conditions before applying', async () => {
    const metadata = await publishTestAttributes(api)
    const process = await api.get('processes', 'process-1-3')
    await api.update('processes', process.id, {
      version: process.version,
      attributes: { ...process.attributes, 'qa-number': 2 },
    })
    const applied = vi.fn()
    renderProcessTest(
      api,
      <SearchDrawer
        filters={{ projectId: process.projectId }}
        settings={settings}
        metadata={metadata}
        mode="list"
        onClose={vi.fn()}
        onApply={applied}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await choose('Field 1', 'Measurement')
    fireEvent.change(screen.getByLabelText('Value 1', { selector: 'input' }), {
      target: { value: '' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(
      await screen.findByText(i18n.t('processes:invalidNumber')),
    ).toBeVisible()
    expect(applied).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Value 1', { selector: 'input' }), {
      target: { value: '2' },
    })
    await choose('Operator 1', 'At least')
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await choose('Operator 2', 'Empty')
    expect(screen.queryByLabelText('Value 2')).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove condition 2' }),
    )
    expect(applied).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() => expect(applied).toHaveBeenCalledOnce())
    const filters = applied.mock.calls[0][0]
    expect(filters.conditions).toEqual([
      { field: 'attributes.qa-number', operator: 'gte', value: 2 },
    ])
    expect(
      (await api.list('processes', filters)).items.map((row) => row.id),
    ).toEqual([process.id])
  })
  it('discards an unconfirmed date draft when the condition field changes', async () => {
    const metadata = await publishTestAttributes(api)
    renderProcessTest(
      api,
      <SearchDrawer
        filters={{ projectId: 'project-1' }}
        settings={settings}
        metadata={metadata}
        mode="list"
        onClose={vi.fn()}
        onApply={vi.fn()}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await choose('Field 1', 'Inspection date')
    const input = screen.getByLabelText('Value 1', { selector: 'input' })
    await userEvent.type(input, '2026-02-30')
    expect(input).toHaveValue('2026-02-30')
    await choose('Field 1', 'Measurement')
    await choose('Field 1', 'Inspection date')
    expect(screen.getByLabelText('Value 1', { selector: 'input' })).toHaveValue(
      '',
    )
  })
  it('retains a failed view save, persists group/aggregate/multiple sorts and chosen columns, and restores editable input', async () => {
    const metadata = await publishTestAttributes(api)
    const baseline = (
      await api.list('versions', { projectId: 'project-1' })
    ).items.find((version) => version.baseline)!
    const applied = vi.fn()
    renderProcessTest(
      api,
      <SearchDrawer
        filters={{ baselineId: baseline.id, projectId: 'project-1' }}
        settings={settings}
        metadata={metadata}
        mode="vertical"
        onClose={vi.fn()}
        onApply={applied}
      />,
    )
    await choose('Combine conditions', 'Any condition (OR)')
    await choose('Group', 'Assignees')
    await choose('Aggregation', 'Average progress')
    await choose('Sort by', 'Progress')
    await choose('Direction', 'Descending')
    await userEvent.click(screen.getByRole('button', { name: 'Add sort' }))
    await choose('Sort by 2', 'Planned effort')
    await choose('Direction 2', 'Descending')
    await choose('Direction 2', 'Ascending')
    await userEvent.click(screen.getByRole('button', { name: 'Add sort' }))
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Remove sort' })[1],
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Planned effort' }),
    )
    await userEvent.click(screen.getByRole('checkbox', { name: 'Priority' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Priority' }))
    const save = screen.getByRole('button', { name: 'Save view' })
    await waitFor(() => expect(save).toBeEnabled())
    await userEvent.click(save)
    expect(await screen.findByText('Enter a value')).toBeVisible()
    fireEvent.change(screen.getByLabelText('View name'), {
      target: { value: 'Review queue' },
    })
    api.setScenario({ failure: 'network' })
    await userEvent.click(save)
    await screen.findByRole('alert')
    expect(screen.getByLabelText('View name')).toHaveValue('Review queue')
    api.setScenario({})
    await userEvent.click(save)
    await screen.findByText('Saved')
    const view = (await api.getPreferences()).views.find(
      (view) => view.name === 'Review queue',
    )!
    expect(view.mode).toBe('vertical')
    expect(view.columns).not.toContain('effort')
    expect(view.groupBy).toBe('assigneeIds')
    expect(view.aggregate).toBe('progress')
    expect(view.sorts).toEqual([
      { field: 'progress', direction: 'desc' },
      { field: 'effort', direction: 'asc' },
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(applied).toHaveBeenCalledWith(
      expect.objectContaining({ conjunction: 'or' }),
      expect.objectContaining({ aggregate: 'progress' }),
    )
  })
  it('temporarily suppresses saved sorts under hierarchy while preserving them for collapsed display', async () => {
    const metadata = await api.getProcessMetadata('project-1')
    const applied = vi.fn()
    renderProcessTest(
      api,
      <SearchDrawer
        filters={{ sort: 'progress' }}
        settings={{
          ...settings,
          expandedIds: ['process-1-1'],
          sorts: [{ field: 'progress', direction: 'desc' }],
        }}
        metadata={metadata}
        mode="horizontal"
        onClose={vi.fn()}
        onApply={applied}
      />,
    )
    await choose('Group', 'Process type')
    await choose('Aggregation', 'Count')
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(applied).toHaveBeenCalledWith(
      expect.objectContaining({ sort: undefined, sorts: [] }),
      expect.objectContaining({
        sorts: [{ field: 'progress', direction: 'desc' }],
        aggregate: 'count',
        groupBy: 'typeCode',
      }),
    )
  })
})
