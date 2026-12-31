import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ApiProvider, type ListFilters } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { problem } from '../../shared/api/errors'
import { i18n, registerNamespace } from '../../shared/i18n'
import ProcessesPage from './ProcessesPage'
import { processes } from './messages'
import styles from '../../features/processes/processes.module.css'
import { processDetail } from '../process-detail/messages'
import { ProjectHeaderActionsContext } from '../../shared/ui/projectHeaderContext'

let api: ReturnType<typeof createStubApi>
const isHierarchyLookup = (filters?: ListFilters) =>
  filters?.conditions?.some((condition) => condition.field === 'parentId') ??
  false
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
function LocationProbe() {
  return <output data-testid="location">{useLocation().search}</output>
}
function setup(path = '/projects/project-1/processes', actions?: HTMLElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[path]}>
          <ProjectHeaderActionsContext.Provider value={actions ?? null}>
            <LocationProbe />
            <Routes>
              <Route
                path="/projects/:id/processes"
                element={<ProcessesPage />}
              />
              <Route path="/projects/:id/gantt" element={<ProcessesPage />} />
              <Route path="/cross-projects/gantt" element={<ProcessesPage />} />
            </Routes>
          </ProjectHeaderActionsContext.Provider>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}

describe('integrated process workspace', () => {
  it('sorts the entire process query and restores hierarchy order with one action', async () => {
    await api.savePreferences({
      ...(await api.getPreferences()),
      processSort: 'endDate',
    })
    setup()
    const firstCode = () =>
      within(screen.getAllByRole('row')[1]).getAllByRole('button')[0]
    const header = () =>
      screen.getByRole('columnheader', { name: 'Process code' })
    await waitFor(() =>
      expect(
        screen.getByRole('columnheader', { name: 'Planned end' }),
      ).toHaveAttribute('aria-sort', 'ascending'),
    )
    await waitFor(() => expect(firstCode()).toHaveTextContent('PJ-2026-001-2'))
    await userEvent.click(within(header()).getByRole('button'))
    await waitFor(() =>
      expect(header()).toHaveAttribute('aria-sort', 'ascending'),
    )
    await waitFor(() => expect(firstCode()).toHaveTextContent('PJ-2026-001-1'))
    expect(within(header()).getByRole('button')).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(firstCode()).toHaveTextContent('PJ-2026-001-5'))
    expect(header()).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(
      screen.getByRole('button', { name: 'Restore hierarchy order' }),
    )
    await waitFor(() => expect(firstCode()).toHaveTextContent('PJ-2026-001-1'))
    expect(header()).not.toHaveAttribute('aria-sort')
  })

  it.each(['approve', 'return'] as const)(
    'links the persisted pending generation to its approval until %s',
    async (decision) => {
      const project = await api.get('projects', 'project-1')
      const preview = await api.trialGeneration({
        projectId: project.id,
        baseVersion: project.version,
        startDate: '2027-01-11',
        templateId: 'template-standard',
      })
      const request = await api.applyGeneration({
        previewId: preview.id,
        reason: 'Generate',
        idempotencyKey: crypto.randomUUID(),
      })
      const count = async () =>
        (await api.list('processes', { projectId: project.id })).total
      expect(await count()).toBe(5)
      setup()
      const label = 'Generation (3) pending approval'
      expect(await screen.findByRole('link', { name: label })).toHaveAttribute(
        'href',
        `/approvals?project=project-1&type=generation&status=pending&proposal=${request.id}`,
      )
      cleanup()
      setup('/projects/project-2/processes')
      await screen.findByText('0 selected')
      expect(
        screen.queryByRole('link', { name: label }),
      ).not.toBeInTheDocument()
      cleanup()
      await api.decideChange({
        changeId: request.id,
        version: request.version,
        decision,
        reason: 'Reviewed',
      })
      setup()
      await screen.findByRole('button', { name: 'PJ-2026-001-5' })
      expect(
        screen.queryByRole('link', { name: label }),
      ).not.toBeInTheDocument()
      expect(await count()).toBe(decision === 'approve' ? 8 : 5)
    },
  )

  it.each(['processes', 'gantt'])(
    'uses saved progress formatting in %s without changing process values',
    async (mode) => {
      const preferences = await api.getPreferences()
      await api.savePreferences({
        ...preferences,
        locale: 'en',
        progressFractionDigits: 2,
        progressRounding: 'truncate',
      })
      const leaf = await api.get('processes', 'process-1-2')
      setup(`/projects/project-1/${mode}`)
      const formatted = `${leaf.progress.toFixed(2)}%`
      if (mode === 'gantt') {
        expect(
          (
            await screen.findAllByRole('button', {
              name: new RegExp(`${leaf.code} ${leaf.name} · ${formatted}`),
            })
          )[0],
        ).toBeVisible()
      } else {
        const list = within(
          await screen.findByRole('region', { name: 'Process list' }),
        )
        const row = (
          await list.findByRole('button', { name: leaf.name })
        ).closest('tr')!
        expect(within(row).getByText(formatted)).toBeVisible()
      }
      expect((await api.get('processes', leaf.id)).progress).toBe(leaf.progress)
    },
  )
  it('places the new process action in the project header', async () => {
    const actions = document.createElement('div')
    document.body.append(actions)
    try {
      setup('/projects/project-1/processes', actions)
      const button = await screen.findByRole('button', { name: 'New process' })
      expect(actions).toContainElement(button)
    } finally {
      actions.remove()
    }
  })

  it('distinguishes parent process labels from leaf task labels', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const leaf = await api.get('processes', 'process-1-2')
    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    for (const label of [parent.code, parent.name]) {
      expect(await list.findByRole('button', { name: label })).toHaveAttribute(
        'data-parent',
        'true',
      )
    }
    for (const label of [leaf.code, leaf.name]) {
      expect(await list.findByRole('button', { name: label })).toHaveAttribute(
        'data-parent',
        'false',
      )
    }
  })

  it('keeps long process names in a dedicated truncation label', async () => {
    const process = await api.get('processes', 'process-1-2')
    const name = '基本設計 作業 1-5 社内レビューおよび顧客承認取得'
    await api.update('processes', process.id, {
      version: process.version,
      name,
    })
    setup()

    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    const button = await list.findByRole('button', { name })
    const label = button.querySelector('span')

    expect(label).toHaveTextContent(name)
    expect(button).toHaveAttribute('title', name)
  })

  it('marks aggregated parent values and explains the marker', async () => {
    // Seed policy leaves progress unset because child process-1-5 has no effort.
    const parent = await api.get('processes', 'process-1-1')
    expect(parent).toMatchObject({ aggregated: true, progressUnset: true })
    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    const row = within(
      (await list.findByRole('button', { name: parent.name })).closest(
        '[role="row"], tr',
      ) as HTMLElement,
    )
    expect(row.getAllByText('Aggregated from child processes')).toHaveLength(2)
    expect(row.getByText('—')).toBeInTheDocument()
    expect(
      await screen.findByText(/aggregated from child processes/i, {
        selector: 'p',
      }),
    ).toBeInTheDocument()
    const child = await api.get('processes', 'process-1-2')
    const leaf = within(
      (await list.findByRole('button', { name: child.name })).closest(
        '[role="row"], tr',
      ) as HTMLElement,
    )
    expect(leaf.queryByText('Aggregated from child processes')).toBeNull()
  })

  it('shows unset aggregated progress as a dash without a Gantt progress fill', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const leaf = await api.get('processes', 'process-1-2')
    setup('/projects/project-1/gantt')
    const bar = (name: string) =>
      screen.findByRole('button', { name: new RegExp(`^${name}.*: `) })
    const fill = (element: HTMLElement) =>
      element
        .closest('[data-gesture-active]')!
        .querySelector('span[aria-hidden="true"][style*="width"]')
    const parentBar = await bar(`${parent.code} ${parent.name} · —`)
    expect(fill(parentBar)).toBeNull()
    expect(fill(await bar(`${leaf.code} ${leaf.name} · \\d`))).not.toBeNull()
  })

  it('starts sibling names at the same position and indents children', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const child = await api.get('processes', 'process-1-2')
    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    const nameCell = async (name: string) =>
      (await list.findByRole('button', { name })).closest<HTMLElement>(
        '[style*="--tree-depth"]',
      )!
    const parentCell = await nameCell(parent.name)
    const childCell = await nameCell(child.name)
    expect(parentCell.style.getPropertyValue('--tree-depth')).toBe('0')
    expect(childCell.style.getPropertyValue('--tree-depth')).toBe('1')
    const parentToggle = parentCell.firstElementChild as HTMLElement
    const childToggle = childCell.firstElementChild
    // Leaf rows keep an empty toggle slot so names line up with their parents.
    expect(
      within(parentToggle).getByRole('button', {
        name: `Collapse ${parent.name}`,
      }),
    ).toBeInTheDocument()
    expect(childToggle?.tagName).toBe('SPAN')
    expect(childToggle).toBeEmptyDOMElement()
    expect(parentToggle.className).toBe(childToggle?.className)
  })

  it('lets deep process names keep space when the name column is minimized', async () => {
    const root = await api.get('processes', 'process-1-1')
    const child = await api.get('processes', 'process-1-2')
    const grandchild = await api.get('processes', 'process-1-4')
    const greatGrandchild = await api.get('processes', 'process-1-5')
    const deepest = await api.get('processes', 'process-1-3')
    await api.update('processes', root.id, {
      version: root.version,
      parentId: null,
    })
    await api.update('processes', child.id, {
      version: child.version,
      parentId: root.id,
    })
    await api.update('processes', grandchild.id, {
      version: grandchild.version,
      parentId: child.id,
    })
    await api.update('processes', greatGrandchild.id, {
      version: greatGrandchild.version,
      parentId: grandchild.id,
    })
    await api.update('processes', deepest.id, {
      version: deepest.version,
      parentId: greatGrandchild.id,
    })

    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    const nameColumn = list.getByRole('separator', { name: /name/i })
    fireEvent.keyDown(nameColumn, { key: 'Home' })

    expect(nameColumn).toHaveAttribute('aria-valuenow', '184')
    const nameButton = await list.findByRole('button', { name: deepest.name })
    expect(nameButton).toHaveStyle({ flex: '1 1 52px', minWidth: '52px' })
    const nameCell = nameButton.closest<HTMLElement>('[style*="--tree-depth"]')!
    const indent = nameCell.firstElementChild
    expect(nameCell.style.getPropertyValue('--tree-depth')).toBe('4')
    expect(indent).toHaveStyle({ marginInlineStart: '64px' })
    expect(nameButton).toHaveAttribute('title', deepest.name)
  })

  it('shows row details once and lets the side-by-side divider move', async () => {
    const process = await api.get('processes', 'process-1-2')
    setup('/projects/project-1/processes?from=2026-11-01&to=2026-11-30')
    const user = userEvent.setup()
    await screen.findByRole('button', { name: process.code })
    await user.click(screen.getByText('View', { selector: 'summary' }))
    await user.click(screen.getByRole('button', { name: 'Side by side' }))
    const gantt = within(
      await screen.findByRole('region', { name: 'Gantt only' }),
    )
    await gantt.findByRole('button', { name: new RegExp(`${process.code}.*:`) })
    expect(gantt.queryByText(process.code)).not.toBeInTheDocument()
    expect(gantt.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(gantt.queryByRole('combobox')).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Process list' })).getByRole(
        'button',
        { name: process.code },
      ),
    ).toBeVisible()
    const divider = screen.getByRole('separator', {
      name: 'Divider between list and Gantt',
    })
    expect(divider).toHaveAttribute('aria-valuenow', '50')
    divider.focus()
    await user.keyboard('{ArrowRight}')
    expect(divider).toHaveAttribute('aria-valuenow', '55')
    await user.keyboard('{End}')
    expect(divider).toHaveAttribute('aria-valuenow', '80')
    await user.click(screen.getByText('View', { selector: 'summary' }))
    await user.click(
      screen.getByLabelText('Week labels', {
        selector: 'button',
        exact: false,
      }),
    )
    await user.click(
      await screen.findByRole('option', { name: 'ISO week number' }),
    )
    expect(gantt.getByTitle('2026-11-02')).toHaveTextContent('Week 45')
  })

  it('keeps week labels in the toolbar in Gantt-only mode', async () => {
    setup('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
    const user = userEvent.setup()
    const gantt = await screen.findByRole('region', { name: 'Gantt only' })
    const weekLabels = await screen.findByLabelText('Week labels', {
      selector: 'button',
      exact: false,
    })

    expect(gantt).not.toContainElement(weekLabels)
    expect(within(gantt).getByText('Process code')).toBeVisible()
    expect(within(gantt).getByText('Process name')).toBeVisible()
    expect(within(gantt).getByText('Progress')).toBeVisible()
    await user.click(weekLabels)
    await user.click(
      await screen.findByRole('option', { name: 'ISO week number' }),
    )
    expect(within(gantt).getByTitle('2026-11-02')).toHaveTextContent('Week 45')
  })

  it('uses the same toolbar field layout for scale and week labels', async () => {
    setup('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
    const user = userEvent.setup()
    const scale = await screen.findByRole('button', { name: /Scale/ })
    const weekLabels = await screen.findByRole('button', {
      name: /Week labels/,
    })
    expect(weekLabels.parentElement).toHaveClass(styles.weekLabelField)
    expect(weekLabels.parentElement).toHaveClass(styles.scaleField)
    expect(scale.parentElement).toHaveClass(styles.scaleField)

    await user.click(scale)
    await user.click(await screen.findByRole('option', { name: 'Day' }))
    expect(screen.queryByRole('button', { name: /Week labels/ })).toBeNull()
    await user.click(scale)
    await user.click(await screen.findByRole('option', { name: 'Month' }))
    expect(screen.queryByRole('button', { name: /Week labels/ })).toBeNull()
    await user.click(scale)
    await user.click(await screen.findByRole('option', { name: 'Week' }))
    const restoredWeekLabels = screen.getByRole('button', {
      name: /Week labels/,
    })
    expect(restoredWeekLabels.parentElement).toHaveClass(styles.scaleField)
    expect(restoredWeekLabels.parentElement).toHaveClass(styles.weekLabelField)
  })

  it('sizes the side-by-side divider from the pointer and the reachable range', async () => {
    setup('/projects/project-1/processes?from=2026-11-01&to=2026-11-30')
    const user = userEvent.setup()
    await screen.findByRole('region', { name: 'Process list' })
    await user.click(screen.getByText('View', { selector: 'summary' }))
    await user.click(screen.getByRole('button', { name: 'Side by side' }))
    const divider = await screen.findByRole('separator', {
      name: 'Divider between list and Gantt',
    })
    expect(divider).toHaveAttribute(
      'aria-controls',
      screen.getByRole('region', { name: 'Process list' }).id,
    )
    // 1012px leaves 1000px for the panes; the Gantt keeps at least 320px.
    vi.spyOn(divider.parentElement!, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(100, 0, 1012, 600),
    )
    fireEvent.pointerDown(divider, { pointerId: 1, clientX: 606 })
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 406 })
    expect(divider).toHaveAttribute('aria-valuenow', '30')
    expect(divider).toHaveAttribute('aria-valuemax', '68')
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 1100 })
    expect(divider).toHaveAttribute('aria-valuenow', '68')
    fireEvent.pointerUp(divider, { pointerId: 1 })
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 406 })
    expect(divider).toHaveAttribute('aria-valuenow', '68')
  })

  it('keeps Gantt row labels when narrow screens stack the side-by-side panes', async () => {
    const matchMedia = window.matchMedia
    window.matchMedia = vi.fn((query: string) => ({
      ...matchMedia(query),
      matches: query === '(max-width: 760px)',
    }))
    try {
      const process = await api.get('processes', 'process-1-2')
      setup('/projects/project-1/processes?from=2026-11-01&to=2026-11-30')
      const user = userEvent.setup()
      await screen.findByRole('button', { name: process.code })
      await user.click(screen.getByText('View', { selector: 'summary' }))
      await user.click(screen.getByRole('button', { name: 'Side by side' }))
      const gantt = within(
        await screen.findByRole('region', { name: 'Gantt only' }),
      )
      expect(await gantt.findByText(process.code)).toBeVisible()
      expect(gantt.getAllByRole('checkbox').length).toBeGreaterThan(0)
      expect(
        screen.queryByRole('separator', {
          name: 'Divider between list and Gantt',
        }),
      ).not.toBeInTheDocument()
    } finally {
      window.matchMedia = matchMedia
    }
  })

  it('keeps a parent bold when its children do not match the search', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const child = await api.get('processes', 'process-1-2')
    setup(`/projects/project-1/processes?q=${encodeURIComponent(parent.name)}`)
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    expect(
      list.queryByRole('button', { name: child.code }),
    ).not.toBeInTheDocument()
    for (const label of [parent.code, parent.name]) {
      await waitFor(() =>
        expect(list.getByRole('button', { name: label })).toHaveAttribute(
          'data-parent',
          'true',
        ),
      )
    }
  })

  it('renders search results before the parent hierarchy lookup finishes', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const listProcesses = api.list.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const listSpy = vi
      .spyOn(api, 'list')
      .mockImplementation(async (resource, filters, signal) => {
        if (
          resource === 'processes' &&
          (filters?.limit === 200 ||
            filters?.parentId ||
            isHierarchyLookup(filters))
        )
          await gate
        return listProcesses(resource, filters, signal)
      })
    try {
      setup(
        `/projects/project-1/processes?q=${encodeURIComponent(parent.name)}`,
      )
      const list = within(
        await screen.findByRole('region', { name: 'Process list' }),
      )
      expect(
        await list.findByRole('button', { name: parent.code }),
      ).toBeVisible()
      const progress = screen.getByRole('img', {
        name: 'Checking parent processes',
      })
      expect(progress).toBeVisible()
      release()
      await waitFor(() =>
        expect(list.getByRole('button', { name: parent.code })).toHaveAttribute(
          'data-parent',
          'true',
        ),
      )
      expect(progress).not.toBeInTheDocument()
      expect(
        listSpy.mock.calls.some(
          ([resource, filters]) =>
            resource === 'processes' &&
            isHierarchyLookup(filters) &&
            filters?.conditions?.some(
              (condition) => condition.value === parent.id,
            ),
        ),
      ).toBe(true)
    } finally {
      release()
    }
  })

  it('does not request parent hierarchy for Gantt-only mode', async () => {
    const listSpy = vi.spyOn(api, 'list')
    setup('/projects/project-1/gantt')
    await screen.findByLabelText('Display start')
    await waitFor(() =>
      expect(
        listSpy.mock.calls.some(
          ([resource, filters]) =>
            resource === 'processes' && filters?.limit === 60,
        ),
      ).toBe(true),
    )
    expect(
      listSpy.mock.calls.some(
        ([resource, filters]) =>
          resource === 'processes' &&
          (filters?.limit === 200 ||
            filters?.parentId ||
            isHierarchyLookup(filters)),
      ),
    ).toBe(false)
  })

  it('keeps results visible and allows retry when a parent lookup fails', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const listProcesses = api.list.bind(api)
    let fail = true
    vi.spyOn(api, 'list').mockImplementation((resource, filters, signal) => {
      if (
        resource === 'processes' &&
        (filters?.parentId === parent.id || isHierarchyLookup(filters)) &&
        fail
      ) {
        fail = false
        return Promise.reject(new Error('lookup failed'))
      }
      return listProcesses(resource, filters, signal)
    })
    setup(`/projects/project-1/processes?q=${encodeURIComponent(parent.name)}`)
    expect(
      await screen.findByText('Unable to determine parent processes'),
    ).toBeVisible()
    const list = within(screen.getByRole('region', { name: 'Process list' }))
    expect(list.getByRole('button', { name: parent.code })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(list.getByRole('button', { name: parent.code })).toHaveAttribute(
        'data-parent',
        'true',
      ),
    )
  })

  it('reports an invalid hierarchy result and allows retry', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const listProcesses = api.list.bind(api)
    let invalid = true
    vi.spyOn(api, 'list').mockImplementation((resource, filters, signal) => {
      if (resource === 'processes' && isHierarchyLookup(filters) && invalid) {
        invalid = false
        return listProcesses(
          resource,
          { projectId: parent.projectId, limit: 1 },
          signal,
        )
      }
      return listProcesses(resource, filters, signal)
    })
    setup(`/projects/project-1/processes?q=${encodeURIComponent(parent.name)}`)
    expect(
      await screen.findByText('Unable to determine parent processes'),
    ).toBeVisible()
    const list = within(screen.getByRole('region', { name: 'Process list' }))
    expect(list.getByRole('button', { name: parent.code })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(list.getByRole('button', { name: parent.code })).toHaveAttribute(
        'data-parent',
        'true',
      ),
    )
  })

  it('uses one child lookup for multiple process rows', async () => {
    const knownParent = await api.get('processes', 'process-1-1')
    const listSpy = vi.spyOn(api, 'list')
    setup()
    await screen.findByRole('region', { name: 'Process list' })
    await waitFor(() =>
      expect(
        listSpy.mock.calls.filter(
          ([resource, filters]) =>
            resource === 'processes' && isHierarchyLookup(filters),
        ),
      ).toHaveLength(1),
    )
    const batch = listSpy.mock.calls.find(
      ([resource, filters]) =>
        resource === 'processes' && isHierarchyLookup(filters),
    )?.[1]
    expect(batch?.conditions).toHaveLength(4)
    expect(
      batch?.conditions?.some(
        (condition) => condition.value === knownParent.id,
      ),
    ).toBe(false)
    expect(batch?.conjunction).toBe('or')
    expect(
      listSpy.mock.calls.some(
        ([resource, filters]) =>
          resource === 'processes' && Boolean(filters?.parentId),
      ),
    ).toBe(false)
  })

  it('checks one child per parent and never enumerates a mixed batch', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const leaf = await api.get('processes', 'process-1-2')
    await api.update('processes', leaf.id, {
      version: leaf.version,
      parentId: null,
    })
    const listProcesses = api.list.bind(api)
    const resultSizes: number[] = []
    const listSpy = vi
      .spyOn(api, 'list')
      .mockImplementation(async (resource, filters, signal) => {
        const page = await listProcesses(resource, filters, signal)
        if (resource === 'processes' && isHierarchyLookup(filters))
          resultSizes.push(page.items.length)
        return resource === 'processes' && filters?.limit === 60
          ? {
              ...page,
              items: page.items.filter((item) =>
                [parent.id, leaf.id].includes(item.id),
              ),
            }
          : page
      })
    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    await waitFor(() =>
      expect(list.getByRole('button', { name: parent.code })).toHaveAttribute(
        'data-parent',
        'true',
      ),
    )
    await waitFor(() =>
      expect(
        listSpy.mock.calls.filter(
          ([resource, filters]) =>
            resource === 'processes' && isHierarchyLookup(filters),
        ),
      ).toHaveLength(2),
    )
    const lookups = listSpy.mock.calls
      .filter(
        ([resource, filters]) =>
          resource === 'processes' && isHierarchyLookup(filters),
      )
      .map(([, filters]) => filters)
    expect(lookups.map((filters) => filters?.limit)).toEqual([1, 1])
    expect(lookups[1]?.conditions?.map((condition) => condition.value)).toEqual(
      [leaf.id],
    )
    expect(lookups.every((filters) => !filters?.cursor)).toBe(true)
    expect(resultSizes).toEqual([1, 0])
    expect(list.getByRole('button', { name: leaf.code })).toHaveAttribute(
      'data-parent',
      'false',
    )
  })

  it('reuses the first hierarchy batch when more result rows load', async () => {
    const last = await api.get('processes', 'process-1-5')
    const listProcesses = api.list.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const listSpy = vi
      .spyOn(api, 'list')
      .mockImplementation(async (resource, filters, signal) => {
        if (resource !== 'processes' || filters?.limit !== 60)
          return listProcesses(resource, filters, signal)
        const laterPage = filters.cursor === 'second-page'
        if (laterPage) await gate
        const page = await listProcesses(
          resource,
          { ...filters, cursor: undefined },
          signal,
        )
        return {
          ...page,
          items: page.items.slice(laterPage ? 3 : 0, laterPage ? 5 : 3),
          nextCursor: laterPage ? null : 'second-page',
        }
      })
    try {
      setup()
      await waitFor(() =>
        expect(
          listSpy.mock.calls.some(
            ([resource, filters]) =>
              resource === 'processes' && isHierarchyLookup(filters),
          ),
        ).toBe(true),
      )
      release()
      expect(
        await screen.findByRole('button', { name: last.code }),
      ).toBeVisible()
      await waitFor(() =>
        expect(
          listSpy.mock.calls.filter(
            ([resource, filters]) =>
              resource === 'processes' && isHierarchyLookup(filters),
          ),
        ).toHaveLength(2),
      )
      const batches = listSpy.mock.calls
        .filter(
          ([resource, filters]) =>
            resource === 'processes' && isHierarchyLookup(filters),
        )
        .map(([, filters]) =>
          filters?.conditions?.map((condition) => condition.value),
        )
      expect(batches.map((batch) => batch?.length)).toEqual([2, 2])
    } finally {
      release()
    }
  })

  it('identifies multiple parents without enumerating their children', async () => {
    const parent = await api.get('processes', 'process-1-1')
    const nestedParent = await api.get('processes', 'process-1-2')
    const nestedChild = await api.get('processes', 'process-1-4')
    await api.update('processes', nestedParent.id, {
      version: nestedParent.version,
      parentId: null,
    })
    await api.update('processes', nestedChild.id, {
      version: nestedChild.version,
      parentId: nestedParent.id,
    })
    const listProcesses = api.list.bind(api)
    const listSpy = vi
      .spyOn(api, 'list')
      .mockImplementation(async (resource, filters, signal) => {
        const page = await listProcesses(
          resource,
          resource === 'processes' && isHierarchyLookup(filters)
            ? { ...filters, limit: 1 }
            : filters,
          signal,
        )
        return resource === 'processes' && filters?.limit === 60
          ? {
              ...page,
              items: page.items.filter((item) =>
                [parent.id, nestedParent.id].includes(item.id),
              ),
            }
          : page
      })
    setup()
    const list = within(
      await screen.findByRole('region', { name: 'Process list' }),
    )
    await waitFor(() =>
      expect(list.getByRole('button', { name: parent.code })).toHaveAttribute(
        'data-parent',
        'true',
      ),
    )
    await waitFor(() =>
      expect(
        list.getByRole('button', { name: nestedParent.code }),
      ).toHaveAttribute('data-parent', 'true'),
    )
    expect(
      listSpy.mock.calls.filter(
        ([resource, filters]) =>
          resource === 'processes' && isHierarchyLookup(filters),
      ),
    ).toHaveLength(2)
  })

  it.each(['/projects/project-1/processes', '/projects/project-1/gantt'])(
    'closes the view menu with Escape and returns focus on %s',
    async (path) => {
      setup(path)
      const user = userEvent.setup()
      const summary = await screen.findByText('View', { selector: 'summary' })
      const menu = summary.parentElement!
      await user.click(summary)
      expect(menu).toHaveAttribute('open')
      screen.getByRole('button', { name: 'Side by side' }).focus()
      await user.keyboard('{Escape}')
      expect(menu).not.toHaveAttribute('open')
      expect(summary).toHaveFocus()
    },
  )

  it('closes the view menu on outside click and when choosing a display mode', async () => {
    setup()
    const user = userEvent.setup()
    const summary = await screen.findByText('View', { selector: 'summary' })
    const menu = summary.parentElement!
    await user.click(summary)
    await user.click(document.body)
    expect(menu).not.toHaveAttribute('open')
    await user.click(summary)
    await user.click(screen.getByRole('button', { name: 'Side by side' }))
    expect(menu).not.toHaveAttribute('open')
    expect(
      await screen.findByRole('region', { name: 'Process list' }),
    ).toBeVisible()
  })

  it('leaves navigation to versions, generation and jobs to the shell', async () => {
    setup('/projects/project-1/gantt')
    await screen.findByLabelText('Display start')
    expect(
      screen.queryByRole('link', { name: 'Compare versions' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Generate processes' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Import / Export' }),
    ).not.toBeInTheDocument()
  })
  it('keeps versions, generation and jobs links in the cross-project workspace', async () => {
    setup('/cross-projects/gantt?projects=project-1,project-2')
    await screen.findByLabelText('Display start')
    expect(
      screen.getByRole('link', { name: 'Compare versions' }),
    ).toHaveAttribute('href', '/projects/project-1/versions')
    expect(
      screen.getByRole('link', { name: 'Generate processes' }),
    ).toHaveAttribute('href', '/projects/project-1/generation')
    expect(
      screen.getByRole('link', { name: 'Import / Export' }),
    ).toHaveAttribute('href', '/jobs?projectId=project-1')
  })
  it('explains selection requirements for unavailable toolbar actions', async () => {
    setup()
    await userEvent.click(
      await screen.findByText('View', { selector: 'summary' }),
    )
    for (const name of [
      'Process details',
      'Bulk change',
      'Schedule change',
      'Bar color',
    ]) {
      expect(screen.getByRole('button', { name })).toHaveAccessibleDescription(
        'Select a process first.',
      )
    }
  })
  it('defaults the display period to the project schedule when no period is in the URL', async () => {
    const project = await api.get('projects', 'project-1')
    const shift = (date: string, days: number) => {
      const value = new Date(`${date}T00:00:00Z`)
      value.setUTCDate(value.getUTCDate() + days)
      return value.toISOString().slice(0, 10)
    }
    setup('/projects/project-1/gantt')
    await waitFor(() =>
      expect(screen.getByLabelText('Display start')).toHaveValue(
        shift(project.startDate!, -7),
      ),
    )
    expect(screen.getByLabelText('Display end')).toHaveValue(
      shift(project.endDate!, 7),
    )
  })

  it('renders server apportioned effort and manual key plans without inferring provenance from baseline IDs', async () => {
    const original = await api.get('processes', 'process-1-3')
    const baseline = (
      await api.list('versions', { projectId: original.projectId })
    ).items.find((version) => version.baseline)!
    await api.update('processes', original.id, {
      version: original.version,
      relationships: [
        {
          id: crypto.randomUUID(),
          kind: 'baseline',
          source: 'manual',
          targetProcessId: 'process-1-4',
          targetVersionId: baseline.id,
        },
      ],
      resourceAllocations: [
        {
          id: crypto.randomUUID(),
          resourceId: 'resource-1',
          role: 'main',
          requiredPersons: 2,
          requiredMachines: null,
          plannedEffort: 4,
          allocationRate: null,
          effectiveStartDate: null,
          effectiveEndDate: null,
          unit: 'h',
          assigneeIds: [],
          responsibleId: null,
        },
      ],
    })
    const projected = await api.get('processes', original.id)
    expect(projected.keyPlans![0].source).toBe('manual')
    setup('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
    expect(
      await screen.findByRole('button', {
        name: new RegExp(
          `^${projected.code}.*${i18n.t('processes:plannedApportionedEffort')}: ${projected.plannedApportionedEffort} ${projected.unit}.*${projected.startDate}`,
        ),
      }),
    ).toBeVisible()
    const label = new RegExp(i18n.t('processes:manualKeyPlan'))
    expect(
      (await screen.findAllByRole('img', { name: label })).length,
    ).toBeGreaterThanOrEqual(2)
    await userEvent.click(
      screen.getByRole('checkbox', { name: i18n.t('processes:keyPlans') }),
    )
    expect(screen.queryAllByRole('img', { name: label })).toHaveLength(0)
  })
  it('exposes named draft creation, sharing and promotion controls', async () => {
    setup('/projects/project-1/gantt')
    await userEvent.click(
      await screen.findByText('View', { selector: 'summary' }),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Plan drafts' }),
    )
    const create = await screen.findByRole('button', {
      name: 'Create plan draft',
    })
    await waitFor(() => expect(create).toBeEnabled())
  })
  it('keeps saved ISO date formatting in the list regardless of UI language', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'yyyy-MM-dd',
      locale: 'en',
      weekStartsOn: 1,
    })
    const process = await api.get('processes', 'process-1-3')
    setup('/projects/project-1/processes?from=2026-11-01&to=2026-11-30')
    expect(
      await screen.findByRole('cell', { name: process.startDate! }),
    ).toBeVisible()
  })
  it('uses saved date and number formatting in accessible gantt bar labels', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'dd/MM/yyyy',
      numberFormat: 'en',
      locale: 'en',
      weekStartsOn: 1,
    })
    const original = await api.get('processes', 'process-1-3')
    const process = await api.update('processes', original.id, {
      version: original.version,
      effort: 12345.67,
    })
    setup('/projects/project-1/gantt?from=2026-11-01&to=2026-11-30')
    if (!process.startDate) throw new Error('Scheduled process required')
    const [year, month, day] = process.startDate.split('-')
    const label = new RegExp(
      `^${process.code}.*12,345\\.67.*${day}/${month}/${year}`,
    )
    expect(await screen.findByRole('button', { name: label })).toBeVisible()
  })
  it('restores saved column preferences without changing canonical data', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      columns: { ...preferences.columns, processes: ['effort'] },
    })
    setup()
    await waitFor(() =>
      expect(
        screen.getByRole('columnheader', { name: 'Planned effort' }),
      ).toBeVisible(),
    )
    expect(
      screen.queryByRole('columnheader', { name: 'Progress' }),
    ).not.toBeInTheDocument()
  })

  it('queues rapid column toggles so none is lost or fails with a version conflict', async () => {
    const save = api.savePreferences.bind(api)
    let release = () => {}
    const spy = vi
      .spyOn(api, 'savePreferences')
      .mockImplementation(async (input) => {
        await new Promise<void>((resolve) => (release = resolve))
        return save(input)
      })
    setup()
    const user = userEvent.setup()
    await screen.findByRole('columnheader', { name: 'Progress' })
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const progress = screen.getByRole('menuitemcheckbox', { name: 'Progress' })
    await waitFor(() => expect(progress).not.toHaveAttribute('aria-disabled'))
    await user.click(progress)
    const start = screen.getByRole('menuitemcheckbox', {
      name: 'Planned start',
    })
    expect(await screen.findByText('Saving…')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('menu')).not.toHaveAttribute('aria-busy')
    // Choices made during a save apply at once and wait for it.
    expect(start).not.toHaveAttribute('aria-disabled')
    await user.click(start)
    expect(start).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.queryByRole('columnheader', { name: 'Planned start' }),
    ).not.toBeInTheDocument()
    expect(spy).toHaveBeenCalledOnce()
    release()
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    release()
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.processes).toEqual([
        'status',
        'endDate',
      ]),
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('restores saved columns after a failed save and applies the selection on retry', async () => {
    vi.spyOn(api, 'savePreferences').mockRejectedValueOnce(
      problem(500, 'error'),
    )
    setup()
    const user = userEvent.setup()
    await screen.findByRole('columnheader', { name: 'Progress' })
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const progress = screen.getByRole('menuitemcheckbox', { name: 'Progress' })
    await waitFor(() => expect(progress).not.toHaveAttribute('aria-disabled'))
    await user.click(progress)
    await screen.findByText('Unable to save')
    await waitFor(() =>
      expect(
        screen.getByRole('columnheader', { name: 'Progress' }),
      ).toBeVisible(),
    )
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: 'Progress' }),
      ).not.toBeInTheDocument(),
    )
  })

  it('queues the layout dialog save while another preference save runs', async () => {
    const save = api.savePreferences.bind(api)
    let release = () => {}
    const spy = vi
      .spyOn(api, 'savePreferences')
      .mockImplementation(async (input) => {
        await new Promise<void>((resolve) => (release = resolve))
        return save(input)
      })
    setup()
    const user = userEvent.setup()
    await screen.findByRole('columnheader', { name: 'Progress' })
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    await user.click(
      screen.getByRole('menuitem', { name: 'Column order and width' }),
    )
    const dialog = within(
      screen.getByRole('dialog', { name: 'Column order and width' }),
    )
    const saveButton = dialog.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(saveButton).toBeEnabled())
    await user.click(
      dialog.getByRole('button', { name: 'Move Planned end left' }),
    )
    await user.click(saveButton)
    await waitFor(() => expect(spy).toHaveBeenCalledOnce())
    await user.click(
      dialog.getByRole('button', { name: 'Move Planned end left' }),
    )
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)
    expect(spy).toHaveBeenCalledOnce()
    // The dialog tells that the save is waiting or running.
    expect(dialog.getByRole('status')).toHaveTextContent('Saving…')
    release()
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    release()
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.processes).toEqual([
        'status',
        'endDate',
        'progress',
        'startDate',
      ]),
    )
    expect(dialog.getByRole('status')).toBeEmptyDOMElement()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('follows the width-dependent default again after resetting the columns', async () => {
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      columns: { ...preferences.columns, processes: ['progress'] },
    })
    const matchMedia = window.matchMedia
    const listeners = new Set<() => void>()
    let tablet = false
    window.matchMedia = vi.fn((query: string): MediaQueryList => ({
      ...matchMedia(query),
      matches: query === '(max-width: 1279px)' && tablet,
      addEventListener: (_type: string, listener: unknown) => {
        listeners.add(listener as () => void)
      },
      removeEventListener: (_type: string, listener: unknown) => {
        listeners.delete(listener as () => void)
      },
    }))
    try {
      setup()
      const user = userEvent.setup()
      await screen.findByRole('columnheader', { name: 'Progress' })
      expect(
        screen.queryByRole('columnheader', { name: 'Status' }),
      ).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Columns' }))
      const reset = screen.getByRole('menuitem', { name: 'Reset to default' })
      await waitFor(() => expect(reset).not.toHaveAttribute('aria-disabled'))
      await user.click(reset)
      await waitFor(async () =>
        expect((await api.getPreferences()).columns).not.toHaveProperty(
          'processes',
        ),
      )
      expect(
        screen.getByRole('columnheader', { name: 'Planned start' }),
      ).toBeVisible()
      tablet = true
      act(() => listeners.forEach((listener) => listener()))
      await waitFor(() =>
        expect(
          screen.queryByRole('columnheader', { name: 'Progress' }),
        ).not.toBeInTheDocument(),
      )
      expect(screen.getByRole('columnheader', { name: 'Status' })).toBeVisible()
      expect(
        screen.queryByRole('columnheader', { name: 'Planned start' }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('columnheader', { name: 'Planned end' }),
      ).toBeVisible()
    } finally {
      window.matchMedia = matchMedia
    }
  })

  describe('at tablet width', () => {
    let matchMedia: typeof window.matchMedia
    beforeEach(() => {
      matchMedia = window.matchMedia
      window.matchMedia = vi.fn((query: string) => ({
        ...matchMedia(query),
        matches: query === '(max-width: 1279px)',
      }))
    })
    afterEach(() => {
      window.matchMedia = matchMedia
    })
    it('defaults to status and planned end and keeps that default unsaved', async () => {
      setup()
      await screen.findByRole('columnheader', { name: 'Planned end' })
      expect(screen.getByRole('columnheader', { name: 'Status' })).toBeVisible()
      for (const name of ['Progress', 'Planned start'])
        expect(
          screen.queryByRole('columnheader', { name }),
        ).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
      await userEvent.click(
        screen.getByRole('menuitem', { name: 'Column order and width' }),
      )
      const dialog = within(
        screen.getByRole('dialog', { name: 'Column order and width' }),
      )
      await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
      await waitFor(async () =>
        expect((await api.getPreferences()).columns).not.toHaveProperty(
          'processes',
        ),
      )
      await userEvent.click(
        dialog.getAllByRole('button', { name: 'Close' }).at(-1)!,
      )
      await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
      await userEvent.click(
        screen.getByRole('menuitemcheckbox', { name: 'Progress' }),
      )
      await waitFor(async () =>
        expect((await api.getPreferences()).columns.processes).toEqual([
          'status',
          'progress',
          'endDate',
        ]),
      )
    })
    it('shows saved columns instead of the tablet default', async () => {
      const preferences = await api.getPreferences()
      await api.savePreferences({
        ...preferences,
        columns: { ...preferences.columns, processes: ['progress'] },
      })
      setup()
      expect(
        await screen.findByRole('columnheader', { name: 'Progress' }),
      ).toBeVisible()
      expect(
        screen.queryByRole('columnheader', { name: 'Status' }),
      ).not.toBeInTheDocument()
    })
  })

  it('starts the direct gantt entry at gantt and keeps all mode controls available', async () => {
    setup('/projects/project-1/gantt')
    expect(
      await screen.findByRole('button', { name: 'Gantt only' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Side by side' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Process list' })).toBeEnabled()
  })

  it('keeps cross-project detail mutations disabled while retaining selection and details', async () => {
    setup('/cross-projects/gantt?projects=project-1,project-2')
    await userEvent.clear(await screen.findByLabelText('Display start'))
    await userEvent.type(screen.getByLabelText('Display start'), '2026-11-01')
    expect(await screen.findByText('Read only')).toBeVisible()
    expect(screen.getByRole('button', { name: 'New process' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Process list' }))
    await waitFor(() =>
      expect(
        screen.getAllByRole('button', { name: 'Process details' }).length,
      ).toBeGreaterThan(1),
    )
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Process details' })[1],
    )
    expect(
      await screen.findByRole('button', { name: 'Edit process' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  })

  it('uses the previous user mode when preferences arrive and persists the next choice', async () => {
    await api.savePreferences({
      ...(await api.getPreferences()),
      processMode: 'vertical',
    })
    setup()
    await screen.findByRole('region', { name: 'Gantt only' })
    await userEvent.click(screen.getByText('View', { selector: 'summary' }))
    expect(screen.getByRole('button', { name: 'Stacked' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Process list' }))
    await waitFor(async () =>
      expect((await api.getPreferences()).processMode).toBe('list'),
    )
    expect(screen.getByTestId('location')).toHaveTextContent('mode=list')
  })

  it('clears URL assignee and status conditions without losing the display period', async () => {
    setup(
      '/projects/project-1/processes?from=2026-11-01&assigneeId=gone&status=completed&mode=list',
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Clear filters' }),
    )
    expect(screen.getByTestId('location')).toHaveTextContent(
      '?from=2026-11-01&mode=list',
    )
    expect(
      screen.queryByRole('button', { name: 'Clear filters' }),
    ).not.toBeInTheDocument()
  })

  it('starts at list, preserves selection and period through all four modes', async () => {
    setup()
    await screen.findByRole('heading', { name: 'Processes & Gantt' })
    await userEvent.click(screen.getByText('View', { selector: 'summary' }))
    expect(
      screen.getByRole('button', { name: 'Process list' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Side by side' }))
    await screen.findByLabelText('Display start')
    await userEvent.clear(screen.getByLabelText('Display start'))
    await userEvent.type(screen.getByLabelText('Display start'), '2026-11-01')
    const process = await api.get('processes', 'process-1-3')
    const select = await screen.findByRole('checkbox', {
      name: `Select ${process.code} ${process.name}`,
    })
    await userEvent.click(select)
    for (const mode of [
      'Side by side',
      'Stacked',
      'Gantt only',
      'Process list',
    ]) {
      await userEvent.click(screen.getByRole('button', { name: mode }))
      if (mode !== 'Process list')
        expect(screen.getByLabelText('Display start')).toHaveValue('2026-11-01')
      else
        expect(screen.queryByLabelText('Display start')).not.toBeInTheDocument()
      expect(screen.getByText('1 selected')).toBeVisible()
    }
    expect(
      await screen.findByRole('checkbox', {
        name: `Select ${process.code} ${process.name}`,
      }),
    ).toBeChecked()
  })

  it('matches the list header to the gantt axis height in split modes', async () => {
    setup()
    // Leaving list mode refetches with the gantt filters and remounts the panes.
    const headerHeight = async () =>
      (
        await screen.findByRole('region', { name: 'Process list' })
      ).style.getPropertyValue('--timeline-header-height')
    expect(await headerHeight()).toBe('')
    await userEvent.click(screen.getByRole('button', { name: 'Side by side' }))
    await waitFor(async () => expect(await headerHeight()).toBe('60px'))
    await userEvent.click(
      screen.getByLabelText('Scale', { selector: 'button' }),
    )
    await userEvent.click(screen.getByRole('option', { name: 'Month' }))
    expect(await headerHeight()).toBe('40px')
    await userEvent.click(screen.getByRole('button', { name: 'Stacked' }))
    expect(await headerHeight()).toBe('40px')
  })

  it('does not apply draft search on close; applies it only through Apply', async () => {
    setup()
    await screen.findByRole('button', { name: 'Search & display' })
    await userEvent.click(
      screen.getByRole('button', { name: 'Search & display' }),
    )
    await userEvent.type(
      screen.getByLabelText('Process name', {
        selector: 'input, select, textarea',
      }),
      'no-matching-process',
    )
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Close' }).at(-1)!,
    )
    expect(screen.queryByText('No matching processes')).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Search & display' }),
    )
    await userEvent.clear(
      screen.getByLabelText('Process name', {
        selector: 'input, select, textarea',
      }),
    )
    await userEvent.type(
      screen.getByLabelText('Process name', {
        selector: 'input, select, textarea',
      }),
      'no-matching-process',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(screen.getByText('No matching processes')).toBeVisible(),
    )
  })
  it('shows clear filters only for real filters and clears the keyword', async () => {
    setup()
    const opener = await screen.findByRole('button', {
      name: 'Search & display',
    })
    await userEvent.click(opener)
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('join=and'),
    )
    expect(
      screen.queryByRole('button', { name: 'Clear filters' }),
    ).not.toBeInTheDocument()

    await userEvent.click(opener)
    await userEvent.type(
      screen.getByLabelText('Process name', {
        selector: 'input, select, textarea',
      }),
      'design',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('q=design'),
    )
    await userEvent.click(
      await screen.findByRole('button', { name: 'Clear filters' }),
    )
    await waitFor(() =>
      expect(screen.getByTestId('location')).not.toHaveTextContent('q='),
    )
    expect(
      screen.queryByRole('button', { name: 'Clear filters' }),
    ).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })
  it('validates a saved view and retains its values before persisting', async () => {
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Search & display' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await userEvent.type(screen.getByLabelText('View name'), 'Incomplete view')
    const saveView = screen.getByRole('button', { name: 'Save view' })
    await waitFor(() => expect(saveView).toBeEnabled())
    await userEvent.click(saveView)
    expect(await screen.findByText('Enter a value')).toBeVisible()
    expect(
      (await api.getPreferences()).views.some(
        (view) => view.name === 'Incomplete view',
      ),
    ).toBe(false)
    expect(screen.getByLabelText('View name')).toHaveValue('Incomplete view')
    await userEvent.type(screen.getByLabelText('Value 1'), 'Assembly')
    await userEvent.click(screen.getByRole('button', { name: 'Save view' }))
    await waitFor(async () =>
      expect(
        (await api.getPreferences()).views.find(
          (view) => view.name === 'Incomplete view',
        )?.filters.conditions?.[0].value,
      ).toBe('Assembly'),
    )
  })
  it('saves numeric baseline delta conditions with the selected baseline', async () => {
    const baseline = (await api.list('versions', { projectId: 'project-1' }))
      .items[0]
    setup('/projects/project-1/gantt')
    await userEvent.click(await screen.findByLabelText('Baseline'))
    await userEvent.click(
      await screen.findByRole('option', {
        name: baseline.names.en || baseline.names.ja,
      }),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Search & display' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Add condition' }))
    await userEvent.click(screen.getByLabelText(/Search field 1/))
    await userEvent.click(
      await screen.findByRole('option', {
        name: 'Baseline start delta (days)',
      }),
    )
    expect(screen.getByLabelText('Value 1')).toHaveAttribute('type', 'number')
    await userEvent.type(screen.getByLabelText('Value 1'), '3')
    await userEvent.type(screen.getByLabelText('View name'), 'Delayed baseline')
    await userEvent.click(screen.getByRole('button', { name: 'Save view' }))
    await waitFor(async () => {
      const saved = (await api.getPreferences()).views.find(
        (view) => view.name === 'Delayed baseline',
      )
      expect(saved?.filters.baselineId).toBe(baseline.id)
      expect(saved?.filters.conditions).toEqual([
        { field: 'baselineStartDelta', operator: 'eq', value: 3 },
      ])
    })
  })
})
