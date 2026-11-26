import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import {
  ApiProvider,
  type Wbs,
  type WbsMetadata,
  type WorkspaceApi,
} from '../../shared/api'
import { registerNamespace } from '../../shared/i18n'
import * as messages from './messages'
import { WbsEditor } from './WbsEditor'

registerNamespace(messages.namespace, messages)
describe('extended WBS controls', () => {
  it('previews changed dates and name atomically, then submits approval without direct updates', async () => {
    const update = vi.fn()
    const previewWbsChange = vi.fn().mockResolvedValue({
      id: 'preview',
      status: 'preview',
      diffs: [
        {
          resource: 'wbs',
          entityId: 'w',
          before: null,
          after: {
            name: 'Revised task',
            startDate: '2026-12-01',
            endDate: '2026-12-02',
          },
        },
      ],
      warnings: [],
      exclusions: [],
    })
    const submitChange = vi.fn().mockResolvedValue({
      id: 'preview',
      status: 'pending',
      diffs: [],
      warnings: [],
      exclusions: [],
    })
    const api = {
      update,
      previewWbsChange,
      submitChange,
      get: vi.fn().mockResolvedValue({ version: 7 }),
      list: vi.fn().mockResolvedValue({ items: [] }),
      getSession: vi.fn().mockResolvedValue({ user: { id: 'u' } }),
      getPreferences: vi.fn().mockResolvedValue({ timeZone: 'UTC' }),
    } as unknown as WorkspaceApi
    const task = {
      id: 'w',
      version: 1,
      name: 'Task',
      startDate: null,
      endDate: null,
      parentId: null,
      order: 0,
      kind: 'task',
      status: 'open',
      progress: null,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      names: { ja: 'Task', en: 'Task' },
    } as unknown as Wbs
    const metadata = {
      defaults: {
        kind: 'task',
        status: 'open',
        progress: null,
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
      },
      kinds: [{ code: 'task', names: { ja: 'タスク', en: 'Task' } }],
      assignees: [],
    } as WbsMetadata
    render(
      <MemoryRouter>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <WbsEditor
              task={task}
              tasks={[task]}
              metadata={metadata}
              projectId="p"
              onClose={vi.fn()}
            />
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByRole('textbox', { name: /タスク名/ }), {
      target: { value: 'Revised task' },
    })
    fireEvent.change(screen.getByLabelText('開始日'), {
      target: { value: '2026-12-01' },
    })
    fireEvent.change(screen.getByLabelText('完了日'), {
      target: { value: '2026-12-02' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: '変更理由' }), {
      target: { value: 'Confirmed dates' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
    await waitFor(() =>
      expect(previewWbsChange).toHaveBeenCalledWith(
        expect.objectContaining({
          startDate: '2026-12-01',
          endDate: '2026-12-02',
          patches: expect.objectContaining({ name: 'Revised task' }),
        }),
      ),
    )
    expect(update).not.toHaveBeenCalled()
    expect(submitChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '変更を申請' }))
    await waitFor(() =>
      expect(submitChange).toHaveBeenCalledWith(
        expect.objectContaining({
          previewId: 'preview',
          reason: 'Confirmed dates',
        }),
      ),
    )
    expect(await screen.findByText('申請済み')).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
  })
  it('saves risk deadline, response, authorized document and related process references', async () => {
    const update = vi.fn().mockResolvedValue({})
    const api = {
      update,
      getSession: vi
        .fn()
        .mockResolvedValue({ user: { id: 'u', roles: ['employee'] } }),
      getPreferences: vi.fn().mockResolvedValue({ timeZone: 'UTC' }),
      list: vi.fn(async (resource: string) => ({
        items:
          resource === 'jobs'
            ? [
                {
                  id: 'doc',
                  name: 'Evidence.pdf',
                  kind: 'attachment',
                  scanStatus: 'clean',
                },
              ]
            : [
                {
                  id: 'process',
                  name: 'Design review',
                  names: { ja: '設計レビュー', en: 'Design review' },
                  code: 'P1',
                },
              ],
      })),
    } as unknown as WorkspaceApi
    const task = {
      id: 'w',
      version: 1,
      name: 'Task',
      parentId: null,
      order: 0,
      kind: 'task',
      status: 'open',
      progress: null,
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      names: { ja: 'Task', en: 'Task' },
    } as unknown as Wbs
    const metadata = {
      defaults: {
        kind: 'task',
        status: 'open',
        progress: null,
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
      },
      kinds: [],
      assignees: [],
      issueKinds: [
        { code: 'issue', names: { ja: '課題', en: 'Issue' } },
        { code: 'risk', names: { ja: 'リスク', en: 'Risk' } },
        { code: 'decision', names: { ja: '決定事項', en: 'Decision' } },
      ],
      issueStatuses: [
        { code: 'open', names: { ja: '未対応', en: 'Open' } },
        { code: 'resolved', names: { ja: '解決済み', en: 'Resolved' } },
      ],
    } as unknown as WbsMetadata
    render(
      <MemoryRouter>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <WbsEditor
              task={task}
              tasks={[task]}
              metadata={metadata}
              projectId="p"
              onClose={vi.fn()}
              evidenceOnly
            />
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '課題を追加' }))
    fireEvent.change(screen.getByRole('textbox', { name: '課題名' }), {
      target: { value: 'Drawing risk' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: /課題の種別/ }), {
      target: { value: 'risk' },
    })
    fireEvent.change(screen.getByRole('combobox', { name: /課題の状態/ }), {
      target: { value: 'open' },
    })
    fireEvent.change(screen.getByLabelText('課題の期限'), {
      target: { value: '2026-12-01' },
    })
    fireEvent.change(screen.getByRole('textbox', { name: '対応内容' }), {
      target: { value: 'Review before release' },
    })
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Evidence.pdf' }),
    )
    fireEvent.click(screen.getByRole('checkbox', { name: 'P1 設計レビュー' }))
    fireEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][2].issueRecords).toEqual([
      expect.objectContaining({
        kind: 'risk',
        dueDate: '2026-12-01',
        response: 'Review before release',
        documentIds: ['doc'],
        relatedProcessIds: ['process'],
      }),
    ])
  })
  it('submits API-selected progress fallback and rounding, preserving zero precision', async () => {
    const update = vi.fn().mockResolvedValue({})
    const api = {
      update,
      getSession: vi.fn().mockResolvedValue({ user: { id: 'u' } }),
      getPreferences: vi.fn().mockResolvedValue({ timeZone: 'UTC' }),
      list: vi.fn().mockResolvedValue({ items: [] }),
    } as unknown as WorkspaceApi
    const task = {
      id: 'w',
      version: 1,
      name: 'Parent',
      parentId: null,
      order: 0,
      kind: 'task',
      status: 'open',
      progress: null,
      progressPolicy: 'effort-weighted',
      assigneeIds: [],
      processIds: [],
      comments: [],
      progressBasis: '',
      names: { ja: 'Parent', en: 'Parent' },
    } as unknown as Wbs
    const metadata = {
      defaults: {
        kind: 'task',
        status: 'open',
        progress: null,
        numberingPolicy: 'preserve',
        progressPolicy: 'manual',
      },
      kinds: [],
      assignees: [],
      progressAggregationDefaults: {
        zeroWeight: 'manual',
        missingWeight: 'unset',
        rounding: { precision: null, mode: 'round' },
      },
      progressAggregationOptions: {
        zeroWeight: ['unset', 'simple-average', 'manual'],
        missingWeight: ['exclude', 'unset', 'zero'],
        roundingModes: ['round', 'floor', 'ceil'],
      },
    } as unknown as WbsMetadata
    render(
      <MemoryRouter>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <WbsEditor
              task={task}
              tasks={[task]}
              metadata={metadata}
              projectId="p"
              onClose={vi.fn()}
              evidenceOnly
            />
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByRole('combobox', { name: /計画工数ゼロ時/ }), {
      target: { value: 'simple-average' },
    })
    fireEvent.change(
      screen.getByRole('combobox', { name: /未入力工数の扱い/ }),
      { target: { value: 'exclude' } },
    )
    fireEvent.change(screen.getByLabelText('丸め桁数'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'タスクを保存' }))
    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(update.mock.calls[0][2].progressAggregation).toEqual({
      zeroWeight: 'simple-average',
      missingWeight: 'exclude',
      rounding: { precision: 0, mode: 'round' },
    })
  })
})
