import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, type WorkspaceApi } from '../../shared/api'
import { registerNamespace } from '../../shared/i18n'
import * as messages from '../../features/wbs/messages'
import WbsPage from './WbsPage'
import 'fake-indexeddb/auto'
import { createStubApi } from '../../shared/api/stub'

registerNamespace(messages.namespace, messages)
describe('WbsPage', () => {
  it('sorts tasks and the Gantt together, keeping selection when restoring the hierarchy', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const client = new QueryClient()
    try {
      render(
        <MemoryRouter initialEntries={['/projects/project-1/wbs']}>
          <QueryClientProvider client={client}>
            <ApiProvider api={api}>
              <Routes>
                <Route path="/projects/:id/wbs" element={<WbsPage />} />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      const task = await screen.findByRole(
        'checkbox',
        { name: '1 設計を選択' },
        { timeout: 5000 },
      )
      const gantt = await screen.findByRole('region', { name: 'ガント' })
      fireEvent.click(task)
      const code = screen.getByRole('button', { name: 'WBS番号' })
      fireEvent.click(code)
      fireEvent.click(code)
      const firstTask = () => screen.getAllByRole('row')[1]
      const firstLabel = () => within(gantt).getAllByRole('checkbox')[0]
      expect(firstTask()).toHaveTextContent('引渡し')
      expect(firstLabel()).toHaveAccessibleName('引渡しを選択')
      fireEvent.click(screen.getByRole('button', { name: '階層の順に戻す' }))
      expect(firstTask()).toHaveTextContent('設計')
      expect(firstLabel()).toHaveAccessibleName('設計を選択')
      expect(task).toBeChecked()
    } finally {
      client.clear()
      await api.dispose()
    }
  })

  it('does not open writable issue deep links for a guest with read-only task access', async () => {
    const api = {
      list: async (resource: string) => ({
        items:
          resource === 'wbs'
            ? [
                {
                  id: 'w',
                  name: 'Read only task',
                  names: { ja: 'Read only task', en: 'Read only task' },
                  code: '1',
                  parentId: null,
                  order: 0,
                  startDate: null,
                  endDate: null,
                  progress: null,
                  kind: 'task',
                  status: 'open',
                  assigneeIds: [],
                  processIds: [],
                },
              ]
            : [],
      }),
      get: async () => ({
        id: 'project',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
      getWbsMetadata: async () => ({
        defaults: {
          kind: 'task',
          status: 'open',
          progress: null,
          numberingPolicy: 'preserve',
          progressPolicy: 'manual',
        },
        kinds: [],
        assignees: [],
      }),
      getSession: async () => ({ user: { id: 'guest', roles: ['guest'] } }),
      getPreferences: async () => ({}),
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter
        initialEntries={['/projects/project/wbs?selected=w&action=issue']}
      >
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route path="/projects/:id/wbs" element={<WbsPage />} />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    await screen.findAllByText('Read only task')
    expect(
      screen.queryByRole('textbox', { name: /課題名/ }),
    ).not.toBeInTheDocument()
    for (const button of screen
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('disabled'))) {
      expect(button).toHaveAccessibleDescription()
    }
  })
  it('compares a completed process with its manual task and opens the same task without changing it', async () => {
    const api = createStubApi({
      databaseName: `wbs-related-${crypto.randomUUID()}`,
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    try {
      const task = await api.get('wbs', 'wbs-1-3')
      const process = await api.get('processes', task.processIds[0])
      await api.update('processes', process.id, {
        version: process.version,
        code: 'QA-01',
        actualEndDate: process.endDate,
        progress: 100,
        status: 'completed',
      })
      const original = await api.get('wbs', task.id)
      expect(original).toMatchObject({
        progress: 0,
        status: 'open',
        progressPolicy: 'manual',
      })
      render(
        <MemoryRouter initialEntries={['/projects/project-1/wbs']}>
          <QueryClientProvider client={client}>
            <ApiProvider api={api}>
              <Routes>
                <Route path="/projects/:id/wbs" element={<WbsPage />} />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      const checkbox = await screen.findByRole('checkbox', {
        name: '3 組立を選択',
      })
      expect(within(checkbox.closest('tr')!).getByText('手動')).toBeVisible()
      fireEvent.click(checkbox)
      fireEvent.click(screen.getByRole('button', { name: '関連工程' }))
      const related = within(
        await screen.findByRole('dialog', { name: '関連工程' }),
      )
      expect(
        related.getByRole('columnheader', { name: '工程番号' }),
      ).toBeVisible()
      expect(
        related.getByRole('columnheader', { name: '工程名' }),
      ).toBeVisible()
      expect(related.getByText('未着手')).toBeVisible()
      expect(related.getByText(/進捗は手動/)).toBeVisible()
      const processRow = within(
        (await related.findByRole('button', { name: 'QA-01' })).closest('tr')!,
      )
      expect(processRow.getByText('組立')).toBeVisible()
      expect(processRow.getByText('完了')).toBeVisible()
      expect(processRow.getByText('100.0%')).toBeVisible()
      fireEvent.click(related.getByRole('button', { name: 'タスクを編集' }))
      const editor = within(
        await screen.findByRole('dialog', { name: 'タスクを編集' }),
      )
      expect(editor.getByRole('textbox', { name: /タスク名/ })).toHaveValue(
        task.name,
      )
      expect(await api.get('wbs', task.id)).toEqual(original)
    } finally {
      client.clear()
      await api.dispose()
    }
  })
  it('shows predecessor task codes and deliverables in the WBS table', async () => {
    const api = createStubApi({
      databaseName: `wbs-columns-${crypto.randomUUID()}`,
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const metadata = await api.getWbsMetadata('project-1')
    const base = {
      ...metadata.defaults,
      projectId: 'project-1',
      description: '',
      code: '',
      parentId: null,
      startDate: '2026-11-03',
      endDate: '2026-11-04',
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
    }
    const predecessor = await api.create('wbs', {
      ...base,
      name: 'Predecessor',
      names: { ja: '先行', en: 'Predecessor' },
      order: 100,
    })
    await api.create('wbs', {
      ...base,
      name: 'Successor',
      names: { ja: '後続', en: 'Successor' },
      order: 101,
      dependencies: [predecessor.id],
      deliverables: ['Design document', 'Test report'],
    })
    const code = (await api.get('wbs', predecessor.id)).code
    expect(code).toBe('6')
    try {
      render(
        <MemoryRouter initialEntries={['/projects/project-1/wbs']}>
          <QueryClientProvider client={client}>
            <ApiProvider api={api}>
              <Routes>
                <Route path="/projects/:id/wbs" element={<WbsPage />} />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      expect(
        await screen.findByText('Design document, Test report'),
      ).toBeInTheDocument()
      const deliverables = screen.getByText('Design document, Test report')
      const cell = deliverables.closest('td') ?? deliverables
      expect(cell.previousElementSibling).toHaveTextContent(code)
      const predecessorRow = screen
        .getByText('先行', { selector: 'td' })
        .closest('tr')!
      expect(
        within(predecessorRow).getByRole('button', { name: code }),
      ).toBeVisible()
      fireEvent.click(screen.getByRole('button', { name: '階層・採番を確認' }))
      const dialog = within(
        await screen.findByRole('dialog', { name: '階層・採番を確認' }),
      )
      expect(dialog.getByRole('row', { name: /6.*先行/ })).toBeVisible()
    } finally {
      client.clear()
      await api.dispose()
    }
  })
  it('uses persisted date display preferences in the table without changing canonical dates', async () => {
    const api = createStubApi({
      databaseName: `wbs-display-${crypto.randomUUID()}`,
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      dateFormat: 'dd/MM/yyyy',
      timeZone: 'America/New_York',
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    const metadata = await api.getWbsMetadata('project-1')
    const task = await api.create('wbs', {
      ...metadata.defaults,
      projectId: 'project-1',
      name: 'Display',
      names: { ja: '表示形式', en: 'Display' },
      description: '',
      code: '',
      parentId: null,
      order: 100,
      startDate: '2026-11-03',
      endDate: '2026-11-04',
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      progress: 70,
      remainingEffort: 14,
    })
    try {
      render(
        <MemoryRouter initialEntries={['/projects/project-1/wbs']}>
          <QueryClientProvider client={client}>
            <ApiProvider api={api}>
              <Routes>
                <Route path="/projects/:id/wbs" element={<WbsPage />} />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      expect(await screen.findByText('03/11/2026')).toBeInTheDocument()
      const progressHeader = screen.getByRole('columnheader', {
        name: '進捗率（%）',
      })
      const remainingHeader = screen.getByRole('columnheader', {
        name: '残工数',
      })
      expect(progressHeader).toHaveAttribute('data-kind', 'number')
      expect(remainingHeader).toHaveAttribute('data-kind', 'number')
      const row = screen
        .getByText('表示形式', { selector: 'td' })
        .closest('tr')!
      expect(within(row).getByText('70.00').closest('td')).toHaveAttribute(
        'data-kind',
        'number',
      )
      expect(within(row).getByText('14').closest('td')).toHaveAttribute(
        'data-kind',
        'number',
      )
      expect((await api.get('wbs', task.id)).startDate).toBe('2026-11-03')
      expect((await api.get('wbs', task.id)).progress).toBe(70)
    } finally {
      client.clear()
      await api.dispose()
    }
  })
  it.each(['issue', 'edit'])(
    'opens summary action=%s on the selected authorized WBS and persists the risk',
    async (action) => {
      const api = createStubApi({
        databaseName: `wbs-summary-${crypto.randomUUID()}`,
      })
      const task = (await api.list('wbs', { projectId: 'project-1' })).items[0]
      if (action === 'edit')
        await api.update('wbs', task.id, {
          version: task.version,
          issueRecords: [
            {
              id: 'existing',
              title: 'Original risk',
              kind: 'risk',
              status: 'open',
              responsibleId: null,
              dueDate: null,
              response: '',
              documentIds: [],
              relatedProcessIds: [],
            },
          ],
        })
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      })
      try {
        render(
          <MemoryRouter
            initialEntries={[
              `/projects/project-1/wbs?selected=${task.id}&action=${action}`,
            ]}
          >
            <QueryClientProvider client={client}>
              <ApiProvider api={api}>
                <Routes>
                  <Route path="/projects/:id/wbs" element={<WbsPage />} />
                </Routes>
              </ApiProvider>
            </QueryClientProvider>
          </MemoryRouter>,
        )
        fireEvent.change(
          await screen.findByRole('textbox', { name: /課題名/ }),
          { target: { value: 'Summary risk' } },
        )
        fireEvent.change(screen.getByRole('combobox', { name: /課題の種別/ }), {
          target: { value: 'risk' },
        })
        fireEvent.change(screen.getByRole('combobox', { name: /課題の状態/ }), {
          target: { value: 'open' },
        })
        fireEvent.change(
          screen.getByLabelText('課題の期限', {
            selector: 'input, select, textarea',
          }),
          {
            target: { value: '2026-12-01' },
          },
        )
        fireEvent.change(screen.getByRole('textbox', { name: '対応内容' }), {
          target: { value: 'Check drawing' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
        await waitFor(async () =>
          expect((await api.get('wbs', task.id)).issueRecords).toContainEqual(
            expect.objectContaining({
              title: 'Summary risk',
              kind: 'risk',
              dueDate: '2026-12-01',
              response: 'Check drawing',
            }),
          ),
        )
      } finally {
        client.clear()
        await api.dispose()
      }
    },
  )
  it('keeps unscheduled tasks and saves a zero progress value with evidence', async () => {
    const task = {
      id: 'w1',
      version: 1,
      projectId: 'project',
      name: 'Unscheduled',
      names: { ja: '日程未設定のタスク', en: 'Unscheduled' },
      code: '1',
      parentId: null,
      order: 0,
      kind: 'task',
      status: 'open',
      startDate: null,
      endDate: null,
      progress: null,
      processIds: [],
      assigneeIds: [],
      comments: [],
      progressBasis: '',
      numberingPolicy: 'preserve',
      warnings: [
        {
          code: 'milestone-delay',
          names: { ja: '承認日が未設定です', en: 'Approval date missing' },
        },
      ],
    }
    const update = vi
      .fn()
      .mockResolvedValue({ ...task, version: 2, progress: 0 })
    const api = {
      list: vi.fn(async (resource: string) => ({
        items: resource === 'wbs' ? [task] : [],
      })),
      get: vi.fn().mockResolvedValue({
        id: 'project',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      }),
      getWbsMetadata: vi.fn().mockResolvedValue({
        canCreate: true,
        canEdit: true,
        mode: 'separate',
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
        defaults: {
          kind: 'task',
          status: 'open',
          progress: null,
          effort: null,
          numberingPolicy: 'preserve',
          progressPolicy: 'manual',
        },
        assignees: [],
        kinds: [],
        issueStatuses: [
          { code: 'open', names: { ja: '未対応', en: 'Open' } },
          { code: 'resolved', names: { ja: '解決済み', en: 'Resolved' } },
        ],
      }),
      getSession: vi.fn().mockResolvedValue({
        user: { id: 'user', name: 'User', roles: ['employee'] },
      }),
      getPreferences: vi.fn().mockResolvedValue({ timeZone: 'Asia/Tokyo' }),
      update,
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/projects/project/wbs']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route path="/projects/:id/wbs" element={<WbsPage />} />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('checkbox', {
        name: '1 日程未設定のタスクを選択',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('承認日が未設定です')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: '1' }))
    fireEvent.click(screen.getByRole('button', { name: '進捗根拠' }))
    fireEvent.change(
      screen.getByLabelText('進捗率（%）', {
        selector: 'input, select, textarea',
      }),
      {
        target: { value: '0' },
      },
    )
    fireEvent.change(screen.getByRole('textbox', { name: '進捗根拠' }), {
      target: { value: 'No work yet' },
    })
    fireEvent.change(screen.getByLabelText('実績値'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: '課題を追加' }))
    fireEvent.change(screen.getByRole('textbox', { name: '課題名' }), {
      target: { value: 'Review evidence' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: /課題の状態/ }), {
      target: { value: 'open' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][2]).toMatchObject({
      progress: 0,
      progressBasis: 'No work yet',
      actualValue: 0,
      version: 1,
      issueRecords: [
        { title: 'Review evidence', status: 'open', responsibleId: null },
      ],
    })
  })
})
