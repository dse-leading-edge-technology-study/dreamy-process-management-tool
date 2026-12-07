import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Routes, Route } from 'react-router-dom'
import { createStubApi } from '../../shared/api/stub'
import { i18n, registerNamespace } from '../../shared/i18n'
import {
  publishTestAttributes,
  renderProcessTest,
  type ProcessTestApi,
} from '../../features/processes/process.test.fixture'
import { getOptionalColumns } from '../../features/processes/columns'
import { processDetail } from '../process-detail/messages'
import { processes } from './messages'
import ProcessesPage from './ProcessesPage'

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
function setup(
  path = '/projects/project-1/processes?from=2026-11-01&to=2026-11-30',
) {
  return renderProcessTest(
    api,
    <Routes>
      <Route path="/projects/:id/processes" element={<ProcessesPage />} />
      <Route path="/cross-projects/gantt" element={<ProcessesPage />} />
    </Routes>,
    path,
  )
}
async function choose(label: string, option: string) {
  await userEvent.click(
    screen.getByLabelText(label, { selector: 'button', exact: false }),
  )
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

describe('workspace display and scheduling interactions', () => {
  it('opens cross-project details and disables all context mutations', async () => {
    const process = await api.get('processes', 'process-1-3')
    setup(
      '/cross-projects/gantt?projects=project-1,project-2&from=2026-11-01&to=2026-11-30',
    )
    const label = await screen.findByRole('button', {
      name: new RegExp(`${process.code}.*:.*–`),
    })
    await userEvent.click(label)
    expect(
      await screen.findByRole('complementary', { name: 'Process details' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    // The detail panel restores focus on the next animation frame.
    await waitFor(() => expect(label).toHaveFocus())
    await userEvent.keyboard('{Shift>}{F10}{/Shift}')
    const menu = await screen.findByRole('menu')
    for (const item of within(menu).getAllByRole('menuitem'))
      expect(item).toHaveAttribute('aria-disabled', 'true')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(label).toHaveFocus())
  })

  it('opens a non-modal detail panel from a bar without selecting a checkbox', async () => {
    setup()
    const process = await api.get('processes', 'process-1-3')
    await screen.findByRole('button', { name: process.code })
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    const bar = await screen.findByRole('button', {
      name: new RegExp(`${process.code}.*:.*–`),
    })
    await userEvent.click(bar)
    const panel = await screen.findByRole('complementary', {
      name: 'Process details',
    })
    expect(
      await within(panel).findByText(`${process.code} ${process.name}`),
    ).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(bar).toHaveFocus())
  })

  it('starts editing on a bar double click and exposes contextual actions', async () => {
    setup()
    const process = await api.get('processes', 'process-1-3')
    await screen.findByRole('button', { name: process.code })
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    const bar = await screen.findByRole('button', {
      name: new RegExp(`${process.code}.*:.*–`),
    })
    await userEvent.dblClick(bar)
    expect(
      await screen.findByRole('dialog', { name: 'Edit process' }),
    ).toBeVisible()
    await userEvent.click(
      within(screen.getByRole('dialog')).getAllByRole('button', {
        name: 'Close',
      })[0],
    )
    fireEvent.contextMenu(bar)
    const menu = await screen.findByRole('menu')
    for (const name of [
      'Edit',
      'Duplicate',
      'Delete',
      'Add dependency',
      'Schedule change',
    ]) {
      expect(within(menu).getByRole('menuitem', { name })).toBeVisible()
    }
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    fireEvent.contextMenu(bar)
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Add dependency' }),
    )
    expect(
      await screen.findByRole('button', { name: /Predecessor 1/ }),
    ).toBeVisible()
    expect(
      screen.getByRole('spinbutton', { name: 'Days to move' }),
    ).toHaveValue(0)
  })

  it('keeps pending deletion open when Escape originates in the confirmation', async () => {
    const process = await api.get('processes', 'process-1-3')
    const deletion = vi
      .spyOn(api, 'delete')
      .mockImplementationOnce(() => new Promise(() => {}))
    setup()
    const code = await screen.findByRole('button', { name: process.code })
    fireEvent.contextMenu(code)
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete' }),
    )
    const confirmation = await screen.findByRole('dialog', {
      name: 'Delete this process?',
    })
    const confirm = within(confirmation).getByRole('button', { name: 'Delete' })
    await userEvent.click(confirm)
    await waitFor(() => expect(deletion).toHaveBeenCalledOnce())
    fireEvent.keyDown(confirm, { key: 'Escape' })
    expect(confirmation).toBeVisible()
  })

  it('restores focus to a process name after opening and closing its editor', async () => {
    const process = await api.get('processes', 'process-1-3')
    setup()
    const name = await within(
      await screen.findByRole('region', { name: 'Process list' }),
    ).findByRole('button', { name: process.name })
    fireEvent.click(name)
    const panel = await screen.findByRole('complementary', {
      name: 'Process details',
    })
    expect(panel).toHaveFocus()
    fireEvent.doubleClick(name)
    const editor = await screen.findByRole('dialog', { name: 'Edit process' })
    await userEvent.click(
      within(editor).getAllByRole('button', { name: 'Close' })[0],
    )
    await userEvent.click(within(panel).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(name).toHaveFocus())
  })

  it('keeps other Gantt selections when clicking a bar to see its details', async () => {
    const process = await api.get('processes', 'process-1-3')
    const other = await api.get('processes', 'process-1-2')
    setup()
    await screen.findByRole('button', { name: process.code })
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    const otherSelection = await screen.findByRole('checkbox', {
      name: new RegExp(`${other.code}.*·`),
    })
    await userEvent.click(otherSelection)
    await userEvent.click(
      screen.getByRole('button', { name: new RegExp(`${process.code}.*:.*–`) }),
    )
    expect(otherSelection).toBeChecked()
    expect(
      screen.getByRole('checkbox', { name: new RegExp(`${process.code}.*·`) }),
    ).toBeChecked()
    expect(
      await screen.findByRole('complementary', { name: 'Process details' }),
    ).toBeVisible()
  })

  it('can reopen the same contextual editor after closing it', async () => {
    const process = await api.get('processes', 'process-1-3')
    setup()
    const row = (
      await screen.findByRole('button', { name: process.code })
    ).closest('tr')!
    for (let attempt = 0; attempt < 2; attempt++) {
      fireEvent.contextMenu(row)
      await userEvent.click(
        await screen.findByRole('menuitem', { name: 'Edit' }),
      )
      const editor = await screen.findByRole('dialog', { name: 'Edit process' })
      await userEvent.click(
        within(editor).getAllByRole('button', { name: 'Close' })[0],
      )
      await waitFor(() => expect(editor).not.toBeVisible())
    }
  })

  it('edits from a process name double-click without editing from the code button', async () => {
    const process = await api.get('processes', 'process-1-3')
    setup()
    const code = await screen.findByRole('button', { name: process.code })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'New process' })).toBeEnabled(),
    )
    fireEvent.doubleClick(code)
    expect(
      screen.queryByRole('complementary', { name: 'Process details' }),
    ).not.toBeInTheDocument()
    await userEvent.dblClick(
      within(screen.getByRole('region', { name: 'Process list' })).getByRole(
        'button',
        { name: process.name },
      ),
    )
    expect(
      await screen.findByRole('dialog', { name: 'Edit process' }),
    ).toBeVisible()
  })

  it('suspends hidden Gantt filters in list mode and restores them on return', async () => {
    const list = vi.spyOn(api, 'list')
    setup()
    await screen.findByRole('button', { name: 'Gantt only' })
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    const assigned = screen.getByRole('checkbox', { name: 'My assignments' })
    await waitFor(() => expect(assigned).toBeEnabled())
    await userEvent.click(assigned)
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'processes',
        expect.objectContaining({
          startDate: '2026-11-01',
          assigneeId: expect.any(String),
          limit: 60,
        }),
        expect.anything(),
      ),
    )
    list.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Process list' }))
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'processes',
        expect.objectContaining({
          startDate: undefined,
          endDate: undefined,
          assigneeId: undefined,
          limit: 60,
        }),
        expect.anything(),
      ),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    expect(
      screen.getByRole('checkbox', { name: 'My assignments' }),
    ).toBeChecked()
  })

  it('suspends baseline conditions in list searches without dropping them', async () => {
    const list = vi.spyOn(api, 'list')
    const baseline = (
      await api.list('versions', { projectId: 'project-1' })
    ).items.find((version) => version.baseline)!
    const condition = { field: 'baselineStartDelta', operator: 'gte', value: 0 }
    setup(
      `/projects/project-1/processes?from=2026-11-01&to=2026-11-30&conditions=${encodeURIComponent(JSON.stringify([condition]))}`,
    )
    await screen.findByRole('button', { name: 'Search & display' })
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'processes',
        expect.objectContaining({ conditions: [], limit: 60 }),
        expect.anything(),
      ),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Search & display' }),
    )
    expect(
      screen.queryByRole('button', { name: /Field 1/ }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    await choose('Baseline', baseline.names.en || baseline.names.ja)
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'processes',
        expect.objectContaining({
          baselineId: baseline.id,
          conditions: [condition],
          limit: 60,
        }),
        expect.anything(),
      ),
    )
  })

  it.each(['process-1-1', 'process-1-2'])(
    'disables dependency entry for protected process %s',
    async (processId) => {
      const process = await api.get('processes', processId)
      setup()
      const row = (
        await screen.findByRole('button', { name: process.code })
      ).closest('tr')!
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'New process' }),
        ).toBeEnabled(),
      )
      fireEvent.contextMenu(row)
      expect(
        await screen.findByRole('menuitem', { name: 'Add dependency' }),
      ).toHaveAttribute('aria-disabled', 'true')
      expect(
        screen.getByRole('menuitem', { name: 'Edit' }),
      ).not.toHaveAttribute('aria-disabled', 'true')
    },
  )

  it('keeps only frequent actions in the toolbar and hides Gantt-only settings in list mode', async () => {
    setup()
    const process = await api.get('processes', 'process-1-3')
    await screen.findByRole('button', { name: process.code })
    expect(
      screen.queryByRole('button', { name: 'Today' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Columns' })).toBeVisible()
    await userEvent.click(screen.getByText('View', { selector: 'summary' }))
    expect(
      screen.queryByRole('checkbox', { name: 'Compress holidays' }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    expect(screen.getByRole('button', { name: 'Today' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Columns' }),
    ).not.toBeInTheDocument()
    expect(
      screen
        .getByRole('checkbox', { name: 'Compress holidays' })
        .closest('[title]'),
    ).toHaveAttribute('title')
  })

  it('persists gantt width across remounts and restores task columns from saved views', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      timeline: { labelWidth: 420, columns: ['code', 'name', 'progress'] },
      views: [
        ...preferences.views,
        {
          id: 'gantt-columns',
          name: 'Task owners',
          resource: 'processes',
          mode: 'gantt',
          filters: {},
          columns: [],
          timeline: { labelWidth: 560, columns: ['name', 'assignees'] },
        },
      ],
    })
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:gantt') }),
    )
    const separator = await screen.findByRole('separator', {
      name: i18n.t('common:timelineLabelWidth'),
    })
    expect(separator).toHaveAttribute('aria-valuenow', '420')
    fireEvent.keyDown(separator, { key: 'ArrowRight' })
    await waitFor(async () =>
      expect((await api.getPreferences()).timeline?.labelWidth).toBe(440),
    )
    cleanup()
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:gantt') }),
    )
    expect(
      await screen.findByRole('separator', {
        name: i18n.t('common:timelineLabelWidth'),
      }),
    ).toHaveAttribute('aria-valuenow', '440')
    await choose('Saved views', 'Task owners')
    expect(
      await screen.findByRole('separator', {
        name: i18n.t('common:timelineLabelWidth'),
      }),
    ).toHaveAttribute('aria-valuenow', '560')
    const timeline = within(
      await screen.findByRole('region', { name: 'Timeline' }),
    )
    expect(timeline.getByText('Assignees', { exact: true })).toBeVisible()
    expect(
      timeline.queryByText('Progress', { exact: true }),
    ).not.toBeInTheDocument()
  })
  it('keeps the required process name column when saved gantt columns omit it', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      timeline: { labelWidth: 560, columns: ['code', 'assignees'] },
    })
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:gantt') }),
    )
    const timeline = within(
      await screen.findByRole('region', { name: 'Timeline' }),
    )
    const nameLabel = i18n.t('processes:name')
    expect(timeline.getByText(nameLabel, { exact: true })).toBeVisible()
    await userEvent.click(
      timeline.getByRole('button', { name: i18n.t('processes:ganttColumns') }),
    )
    const menu = within(
      await screen.findByRole('menu', {
        name: i18n.t('processes:ganttColumns'),
      }),
    )
    const name = menu.getByRole('menuitemcheckbox', { name: nameLabel })
    expect(name).toHaveAttribute('aria-checked', 'true')
    expect(name).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(name)
    expect(name).toHaveAttribute('aria-checked', 'true')
  })
  it('places the gantt column menu in the viewport so a short timeline cannot clip it', async () => {
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:gantt') }),
    )
    const timeline = within(
      await screen.findByRole('region', { name: 'Timeline' }),
    )
    const trigger = timeline.getByRole('button', {
      name: i18n.t('processes:ganttColumns'),
    })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 120, y: 200, width: 16, height: 24 }),
    )
    await userEvent.click(trigger)
    const menu = await screen.findByRole('menu', {
      name: i18n.t('processes:ganttColumns'),
    })
    expect(menu).toHaveStyle({ top: '228px', left: '120px' })
  })
  it.each([
    { blankJapanese: false, expected: 'Japanese name' },
    { blankJapanese: true, expected: 'ID' },
  ])(
    'falls back to the $expected for blank localized gantt assignee names',
    async ({ blankJapanese }) => {
      const records = (await api.list('processes', { projectId: 'project-1' }))
        .items
      const assigneeId = records.find((row) => row.assigneeIds.length > 0)!
        .assigneeIds[0]
      const original = api.getProcessMetadata.bind(api)
      const person = (await original('project-1')).assignees!.find(
        (candidate) => candidate.id === assigneeId,
      )!
      vi.spyOn(api, 'getProcessMetadata').mockImplementation(
        async (...args) => {
          const metadata = await original(...args)
          return {
            ...metadata,
            assignees: (metadata.assignees ?? []).map((candidate) => ({
              ...candidate,
              names: { ja: blankJapanese ? '' : candidate.names.ja, en: '' },
            })),
          }
        },
      )
      const preferences = await api.getPreferences()
      await api.savePreferences({
        ...preferences,
        timeline: { labelWidth: 560, columns: ['code', 'assignees'] },
      })
      setup()
      await screen.findByRole('button', { name: 'PJ-2026-001-1' })
      await userEvent.click(
        screen.getByRole('button', { name: i18n.t('processes:gantt') }),
      )
      const timeline = within(
        await screen.findByRole('region', { name: 'Timeline' }),
      )
      expect(
        await timeline.findAllByText(
          blankJapanese ? assigneeId : person.names.ja,
          { exact: true },
        ),
      ).not.toHaveLength(0)
    },
  )
  it('resolves cross-project gantt assignee names from resources of every selected project', async () => {
    const otherPerson = {
      id: 'resource-cross-person',
      projectId: 'project-2',
      code: 'EMP-X',
      parentId: null,
      kind: 'person' as const,
      unit: 'h',
      capacity: 8,
      calendarId: null,
      name: 'Other Taro',
      names: { ja: 'Other Taro JA', en: 'Other Taro' },
      description: '',
    }
    const list = api.list.bind(api) as (
      ...args: Parameters<typeof api.list>
    ) => Promise<{ items: unknown[] }>
    vi.spyOn(api, 'list').mockImplementation((async (
      ...args: Parameters<typeof api.list>
    ) => {
      const result = await list(...args)
      if (args[0] === 'resources')
        return { ...result, items: [...result.items, otherPerson] }
      if (args[0] === 'processes')
        return {
          ...result,
          items: result.items.map((row) =>
            (row as { projectId: string }).projectId === 'project-2'
              ? { ...(row as object), assigneeIds: [otherPerson.id] }
              : row,
          ),
        }
      return result
    }) as typeof api.list)
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      timeline: { labelWidth: 560, columns: ['code', 'assignees'] },
    })
    renderProcessTest(
      api,
      <Routes>
        <Route path="/cross-projects/gantt" element={<ProcessesPage />} />
      </Routes>,
      '/cross-projects/gantt?projects=project-1,project-2&from=2026-11-01&to=2026-11-30',
    )
    const timeline = within(
      await screen.findByRole('region', { name: 'Timeline' }),
    )
    expect(
      await timeline.findAllByText('Other Taro', { exact: true }),
    ).not.toHaveLength(0)
    expect(timeline.queryByText(otherPerson.id)).not.toBeInTheDocument()
  })
  it('resolves gantt assignee names from later pages of project resources', async () => {
    const pagedPerson = {
      id: 'resource-paged-person',
      projectId: 'project-1',
      code: 'EMP-P',
      parentId: null,
      kind: 'person' as const,
      unit: 'h',
      capacity: 8,
      calendarId: null,
      name: 'Paged Hanako',
      names: { ja: 'Paged Hanako', en: 'Paged Hanako' },
      description: '',
    }
    const list = api.list.bind(api) as (
      ...args: Parameters<typeof api.list>
    ) => Promise<{ items: unknown[]; nextCursor?: string | null }>
    vi.spyOn(api, 'list').mockImplementation((async (
      ...args: Parameters<typeof api.list>
    ) => {
      if (args[0] === 'resources' && args[1]?.cursor === 'resources-page-2')
        return { items: [pagedPerson], nextCursor: null }
      const result = await list(...args)
      if (args[0] === 'resources')
        return { ...result, nextCursor: 'resources-page-2' }
      if (args[0] === 'processes')
        return {
          ...result,
          items: result.items.map((row) => ({
            ...(row as object),
            assigneeIds: [pagedPerson.id],
          })),
        }
      return result
    }) as typeof api.list)
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      timeline: { labelWidth: 560, columns: ['code', 'name', 'assignees'] },
    })
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(
      screen.getByRole('button', { name: i18n.t('processes:gantt') }),
    )
    const timeline = within(
      await screen.findByRole('region', { name: 'Timeline' }),
    )
    expect(
      await timeline.findAllByText('Paged Hanako', { exact: true }),
    ).not.toHaveLength(0)
    expect(timeline.queryByText(pagedPerson.id)).not.toBeInTheDocument()
  })
  it('creates a process through the workspace and selects its server-generated identity', async () => {
    setup()
    const create = await screen.findByRole('button', {
      name: i18n.t('processes:new'),
    })
    await waitFor(() => expect(create).toBeEnabled())
    await userEvent.click(create)
    const name = await screen.findByLabelText(/Process name/, {
      selector: 'input',
    })
    await userEvent.type(name, 'Final equipment inspection')
    await userEvent.type(
      screen.getByLabelText('Process code', { selector: 'input' }),
      'QA-FINAL',
    )
    const metadata = await api.getProcessMetadata('project-1')
    await choose('Process type', metadata.processTypes[0].names.en)
    fireEvent.change(
      screen.getByLabelText(/Planned start/, { selector: 'input' }),
      { target: { value: '2026-11-22' } },
    )
    fireEvent.change(
      screen.getByLabelText(/Planned end/, { selector: 'input' }),
      { target: { value: '2026-11-25' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    const created = (
      await api.list('processes', { projectId: 'project-1' })
    ).items.find((process) => process.name === 'Final equipment inspection')!
    expect(created).toMatchObject({
      startDate: '2026-11-22',
      endDate: '2026-11-25',
    })
    expect(created.code).not.toBe('')
    expect(
      screen.getByRole('checkbox', {
        name: `Select ${created.code} ${created.name}`,
      }),
    ).toBeChecked()
    expect(screen.getByText('1 selected')).toBeVisible()
  })
  it('persists selected columns, reorders and resizes them, and renders published values rather than storage codes', async () => {
    const metadata = await publishTestAttributes(api)
    const original = await api.get('processes', 'process-1-3')
    const changed = await api.update('processes', original.id, {
      version: original.version,
      effort: 0,
      progress: 25,
      barColor: '#112233',
      attributes: {
        ...original.attributes,
        'qa-approved': false,
        'qa-date': '2026-11-12',
        'qa-number': 0,
        'qa-select': 'urgent',
        'qa-text': 'Inspected',
      },
    })
    setup()
    await screen.findByRole('button', { name: changed.code })
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = within(screen.getByRole('menu', { name: 'Columns' }))
    const occurrences = new Map<string, number>()
    for (const column of getOptionalColumns(metadata.attributes)) {
      const label = column.names?.en || i18n.t(`processes:${column.id}`)
      const index = occurrences.get(label) ?? 0
      occurrences.set(label, index + 1)
      const item = (
        await menu.findAllByRole('menuitemcheckbox', { name: label })
      )[index]
      if (item.getAttribute('aria-checked') !== 'true')
        await userEvent.click(item)
    }
    await userEvent.click(
      menu.getByRole('menuitemcheckbox', { name: 'Planned effort' }),
    )
    await userEvent.click(
      menu.getByRole('menuitemcheckbox', { name: 'Planned effort' }),
    )
    await userEvent.click(
      menu.getByRole('menuitem', { name: 'Column order and width' }),
    )
    const dialog = within(
      screen.getByRole('dialog', { name: 'Column order and width' }),
    )
    await userEvent.click(
      dialog.getByRole('button', {
        name: i18n.t('processes:moveLeft', { name: 'Planned effort' }),
      }),
    )
    await userEvent.click(
      dialog.getByRole('button', {
        name: i18n.t('processes:moveRight', { name: 'Planned effort' }),
      }),
    )
    const widthField = dialog.getByLabelText(
      i18n.t('processes:columnWidth', { name: 'Planned effort' }),
    )
    await userEvent.clear(widthField)
    await userEvent.type(widthField, '220{Enter}')
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.processes).toContain(
        'attributes.qa-select',
      ),
    )
    await userEvent.click(
      dialog.getAllByRole('button', { name: 'Close' }).at(-1)!,
    )
    const row = within(
      screen.getByRole('row', {
        name: new RegExp(`${changed.code}.*${changed.name}`),
      }),
    )
    expect(row.getByText('0 h')).toBeVisible()
    expect(row.getByText('25.0%')).toBeVisible()
    expect(row.getByText('Inspected')).toBeVisible()
    expect(row.getByText('No', { exact: true })).toBeVisible()
    expect(row.getByText('Urgent', { exact: true })).toBeVisible()
    expect(
      screen.getByRole('columnheader', { name: 'Measurement' }),
    ).toHaveAttribute('data-kind', 'number')
    expect(
      screen.getByRole('columnheader', { name: 'Inspection date' }),
    ).toHaveAttribute('data-kind', 'date')
    expect(row.getByText('0', { exact: true }).closest('td')).toHaveAttribute(
      'data-kind',
      'number',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    await userEvent.click(
      screen.getByRole('menuitem', { name: 'Column order and width' }),
    )
    expect(
      screen.getByLabelText(
        i18n.t('processes:columnWidth', { name: 'Planned effort' }),
      ),
    ).toHaveValue(220)
  })

  it('saves column choices at once and clears them when reset to the default', async () => {
    setup()
    await screen.findByRole('button', { name: 'PJ-2026-001-1' })
    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const menu = within(screen.getByRole('menu', { name: 'Columns' }))
    await userEvent.click(
      menu.getByRole('menuitemcheckbox', { name: i18n.t('processes:status') }),
    )
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.processes).toEqual([
        'progress',
        'startDate',
        'endDate',
      ]),
    )
    expect(screen.getByRole('menu', { name: 'Columns' })).toBeVisible()
    await userEvent.click(
      menu.getByRole('menuitem', { name: i18n.t('common:resetColumns') }),
    )
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.processes).toBeUndefined(),
    )
    expect(
      screen.getByRole('columnheader', { name: i18n.t('processes:status') }),
    ).toBeVisible()
  })
  it('shows a dash for effort in a group that contains only parents', async () => {
    const records = (await api.list('processes', { projectId: 'project-1' }))
      .items
    const parent = records.find((row) => row.id === 'process-1-1')!
    expect(parent.aggregated).toBe(true)
    expect(records.every((row) => row.typeCode)).toBe(true)
    // Only the parent lacks a process type, so its group has no leaves.
    await api.update('processes', parent.id, {
      version: parent.version,
      typeCode: '',
    })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      views: [
        ...preferences.views,
        {
          id: 'parent-only-view',
          name: 'Parent only',
          resource: 'processes',
          mode: 'list',
          filters: { projectId: 'project-1' },
          columns: ['effort'],
          groupBy: 'typeCode',
          aggregate: 'effort',
          sorts: [],
          expandedIds: [],
        },
      ],
    })
    setup()
    await screen.findByRole('button', { name: parent.code })
    await choose('Saved views', 'Parent only')
    expect(
      await screen.findByText(`${i18n.t('processes:none')} · —`),
    ).toBeVisible()
  })

  it.each([
    ['status', 'count'],
    ['typeCode', 'progress'],
    ['assigneeIds', 'effort'],
  ] as const)(
    'loads saved %s grouping and %s aggregation with public group names',
    async (groupBy, aggregate) => {
      const metadata = await api.getProcessMetadata('project-1')
      const records = (await api.list('processes', { projectId: 'project-1' }))
        .items
      const preferences = await api.getPreferences()
      await api.savePreferences({
        ...preferences,
        views: [
          ...preferences.views,
          {
            id: 'grouped-process-view',
            name: 'Grouped inspection',
            resource: 'processes',
            mode: 'list',
            filters: { projectId: 'project-1' },
            columns: ['progress', 'effort'],
            groupBy,
            aggregate,
            sorts: [{ field: 'name', direction: 'desc' }],
            expandedIds: [],
            columnWidths: { effort: 210 },
          },
        ],
      })
      setup()
      await screen.findByRole('button', { name: records[0].code })
      await choose('Saved views', 'Grouped inspection')
      const label =
        groupBy === 'status'
          ? i18n.t(`processes:statuses.${records[0].status}`)
          : groupBy === 'typeCode'
            ? metadata.processTypes.find(
                (type) => type.id === records[0].typeCode,
              )!.names.en
            : (metadata.assignees ?? []).find(
                (person) => person.id === records[0].assigneeIds[0],
              )!.names.en
      const members = records.filter((row) =>
        groupBy === 'status'
          ? row.status === records[0].status
          : groupBy === 'typeCode'
            ? row.typeCode === records[0].typeCode
            : row.assigneeIds.join(', ') === records[0].assigneeIds.join(', '),
      )
      // Progress and effort headings use leaf rows only, so rolled-up parents
      // are not counted on top of their children.
      const leaves = members.filter((row) => !row.aggregated)
      const value =
        aggregate === 'count'
          ? String(members.length)
          : aggregate === 'progress'
            ? `${(leaves.reduce((sum, row) => sum + row.progress, 0) / leaves.length).toFixed(1)}%`
            : `${leaves.reduce((sum, row) => sum + (row.effort ?? 0), 0)} ${records[0].unit}`
      if (aggregate !== 'count')
        expect(leaves.length).toBeLessThan(members.length)
      expect(await screen.findByText(`${label} · ${value}`)).toBeVisible()
      await userEvent.click(screen.getByRole('button', { name: 'Expand all' }))
      expect(screen.getByText(i18n.t('processes:hierarchySort'))).toBeVisible()
      await userEvent.click(
        screen.getByRole('button', { name: 'Collapse all' }),
      )
      expect(screen.getByText(`${label} · ${value}`)).toBeVisible()
      expect(
        (await api.getPreferences()).views.find(
          (view) => view.id === 'grouped-process-view',
        )?.sorts,
      ).toEqual([{ field: 'name', direction: 'desc' }])
    },
  )

  it('retains selection while changing periods, assignees, baselines, grain and compression and inspects both dependency directions', async () => {
    const record = await api.get('processes', 'process-1-3')
    const metadata = await api.getProcessMetadata('project-1')
    const baseline = (await api.list('versions', { projectId: 'project-1' }))
      .items[0]
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Dependencies' }),
    )
    expect(
      screen.getByRole('dialog', { name: 'Dependencies' }),
    ).toHaveTextContent('0 selected')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: record.code }))
    await userEvent.click(screen.getByRole('button', { name: 'Dependencies' }))
    const dependencyDialog = within(
      screen.getByRole('dialog', { name: 'Dependencies' }),
    )
    const predecessor = await api.get('processes', record.dependencies[0])
    expect(dependencyDialog.getByText(predecessor.name)).toBeVisible()
    await userEvent.click(
      dependencyDialog.getByRole('checkbox', { name: 'Dependencies' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(screen.getByRole('button', { name: 'Side by side' }))
    await choose('Assignees', (metadata.assignees ?? [])[0].names.en)
    await choose('Assignees', 'All')
    await waitFor(() =>
      expect(
        screen.getByRole('checkbox', { name: 'My assignments' }),
      ).toBeEnabled(),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'My assignments' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'My assignments' }),
    )
    await choose('Baseline', baseline.names.en)
    await choose('Baseline', 'None')
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    await choose('Scale', 'Week')
    await choose('Scale', 'Month')
    await choose('Scale', 'Day')
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Compress holidays' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Compress holidays' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByLabelText('Display start')).not.toHaveValue('2026-11-01')
    fireEvent.change(screen.getByLabelText('Display start'), {
      target: { value: '2026-11-30' },
    })
    fireEvent.change(screen.getByLabelText('Display end'), {
      target: { value: '2026-11-01' },
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      i18n.t('processes:invalidDate'),
    )
    fireEvent.change(screen.getByLabelText('Display start'), {
      target: { value: '2026-11-01' },
    })
    fireEvent.change(screen.getByLabelText('Display end'), {
      target: { value: '2026-11-30' },
    })
    expect(screen.getByText('1 selected')).toBeVisible()
    expect((await api.get('processes', record.id)).startDate).toBe(
      record.startDate,
    )
  })

  it('moves and resizes through keyboard previews without changing the canonical schedule, then edits a permitted row color', async () => {
    const record = await api.get('processes', 'process-1-5')
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: record.code }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Bulk change' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(
      screen.getByRole('button', { name: 'Schedule change' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Gantt only' }))
    const bar = await screen.findByRole('button', {
      name: new RegExp(`^${record.code}.*${record.startDate}`),
    })
    await waitFor(() => expect(bar).toBeEnabled())
    bar.focus()
    await userEvent.keyboard('{ArrowRight}')
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Change preview & request' }),
    )
    await userEvent.type(
      dialog.getByLabelText(/Reason for change/),
      'Move after equipment inspection',
    )
    await userEvent.click(
      dialog.getByRole('button', { name: 'Refresh preview' }),
    )
    await waitFor(() =>
      expect(
        dialog.getByRole('button', { name: 'Submit for approval' }),
      ).toBeEnabled(),
    )
    await userEvent.click(
      dialog.getByRole('button', { name: 'Submit for approval' }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Change preview & request' }),
      ).not.toBeInTheDocument(),
    )
    const pending = (
      await api.list('changes', { projectId: 'project-1' })
    ).items.find((change) => change.status === 'pending')!
    expect(pending.diffs.some((diff) => diff.entityId === record.id)).toBe(true)
    expect((await api.get('processes', record.id)).startDate).toBe(
      record.startDate,
    )
    const draft = screen.getByRole('checkbox', {
      name: `Schedule drafts ${pending.id.slice(0, 8)}`,
    })
    await userEvent.click(draft)
    await userEvent.click(draft)
    const endpoint = screen.getByRole('button', {
      name: new RegExp(`^Resize: ${record.code}.*${record.endDate}`),
    })
    endpoint.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(
      await screen.findByRole('dialog', { name: 'Change preview & request' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bar color' }))
    fireEvent.change(
      within(
        await screen.findByRole('dialog', { name: 'Bar color' }),
      ).getByLabelText('Bar color', { selector: 'input' }),
      { target: { value: '#22aa44' } },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () =>
      expect((await api.get('processes', record.id)).barColor).toBe('#22aa44'),
    )
    expect((await api.get('processes', record.id)).endDate).toBe(record.endDate)
  })
})
