import 'fake-indexeddb/auto'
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
import formLayout from '../../shared/ui/form-layout.module.css'
import * as messages from '../../features/generation/messages'
import GenerationPage from './GenerationPage'
import { createStubApi } from '../../shared/api/stub'

registerNamespace(messages.namespace, messages)
describe('GenerationPage', () => {
  it('explains how to make generation available when no templates are available', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    vi.spyOn(api, 'list').mockResolvedValue({
      items: [],
      nextCursor: null,
      total: 0,
      calculatedAt: new Date().toISOString(),
    })
    try {
      render(
        <MemoryRouter initialEntries={['/projects/project-1/generation']}>
          <QueryClientProvider
            client={
              new QueryClient({ defaultOptions: { queries: { retry: false } } })
            }
          >
            <ApiProvider api={api}>
              <Routes>
                <Route
                  path="/projects/:id/generation"
                  element={<GenerationPage />}
                />
              </Routes>
            </ApiProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      )
      const trial = await screen.findByRole('button', {
        name: '試算・差分表示',
      })
      expect(trial).toBeDisabled()
      expect(trial).toHaveAccessibleDescription(
        '利用できるテンプレートがありません。管理画面でテンプレートを利用可能にしてください。',
      )
    } finally {
      await api.dispose()
    }
  })
  it('allows blank base date and overwrite policy when effective server rules do not require them', async () => {
    const trialGeneration = vi.fn().mockResolvedValue({
      id: 'preview',
      kind: 'generation',
      status: 'preview',
      diffs: [],
      warnings: [],
      exclusions: [],
      expiresAt: '2099-01-01T00:00:00Z',
    })
    const api = {
      get: vi.fn().mockResolvedValue({
        id: 'project',
        version: 1,
        startDate: '2026-11-26',
        attributes: {},
      }),
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'template',
            version: 2,
            kind: 'template',
            status: 'published',
            name: 'Template',
            names: { ja: 'テンプレート', en: 'Template' },
            inputDefinitions: [],
            values: {},
            policyOptions: ['preserve-manual'],
          },
        ],
      }),
      getGenerationRules: vi.fn().mockResolvedValue({
        baseDateRequired: false,
        overwritePolicyRequired: false,
      }),
      trialGeneration,
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/projects/project/generation']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route
                path="/projects/:id/generation"
                element={<GenerationPage />}
              />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    fireEvent.change(
      await screen.findByRole('combobox', { name: /利用するテンプレート版/ }),
      { target: { value: 'template' } },
    )
    fireEvent.change(screen.getByLabelText('基準日'), { target: { value: '' } })
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '試算・差分表示' }),
      ).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole('button', { name: '試算・差分表示' }))
    await waitFor(() =>
      expect(trialGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ startDate: undefined, policy: undefined }),
      ),
    )
  })
  it('places cancellation with the generation form actions', async () => {
    const api = {
      get: vi.fn().mockResolvedValue({
        id: 'project',
        version: 1,
        startDate: '2026-11-26',
        attributes: {},
      }),
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'template',
            version: 2,
            kind: 'template',
            status: 'published',
            name: 'Template',
            names: { ja: 'テンプレート', en: 'Template' },
            inputDefinitions: [],
            values: {},
            policyOptions: ['preserve-manual'],
          },
        ],
      }),
      getGenerationRules: vi.fn().mockResolvedValue({
        baseDateRequired: false,
        overwritePolicyRequired: false,
      }),
      trialGeneration: vi.fn(),
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/projects/project/generation']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route
                path="/projects/:id/generation"
                element={<GenerationPage />}
              />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )

    const template = await screen.findByRole('combobox', {
      name: /利用するテンプレート版/,
    })
    const form = template.closest('form')
    const cancel = screen.getByRole('button', { name: '取消' })
    expect(form).toHaveClass(formLayout.form)
    expect(form).toContainElement(cancel)
    expect(cancel.closest(`.${formLayout.actions}`)).toHaveClass(
      formLayout.actions,
    )
  })
  it('trials without canonical writes, requires policy, and applies the preview', async () => {
    const trialGeneration = vi.fn().mockResolvedValue({
      id: 'preview',
      kind: 'generation',
      status: 'preview',
      diffs: [
        {
          resource: 'processes',
          entityId: 'candidate',
          before: null,
          after: {
            id: 'candidate',
            code: 'G1',
            name: 'Candidate',
            names: { ja: '候補', en: 'Candidate' },
            parentId: null,
            startDate: '2026-11-26',
            endDate: '2026-11-27',
            effort: 0,
            unit: 'h',
            attributes: {},
          },
        },
      ],
      exclusions: [],
      warnings: [],
      expiresAt: '2099-01-01T00:00:00Z',
      baseVersion: 1,
    })
    const applyGeneration = vi.fn().mockResolvedValue({ status: 'pending' })
    const update = vi.fn()
    const api = {
      get: vi.fn().mockResolvedValue({
        id: 'project',
        version: 1,
        startDate: '2026-11-26',
        attributes: {},
      }),
      list: vi.fn().mockResolvedValue({
        items: [
          {
            id: 'template',
            version: 2,
            kind: 'template',
            status: 'published',
            name: 'Template',
            names: { ja: 'テンプレート', en: 'Template' },
            schema: [],
            values: { policyOptions: 'preserve-manual,replace-generated' },
          },
        ],
      }),
      trialGeneration,
      applyGeneration,
      update,
      getGenerationRules: vi.fn().mockResolvedValue({
        baseDateRequired: true,
        overwritePolicyRequired: true,
      }),
    } as unknown as WorkspaceApi
    render(
      <MemoryRouter initialEntries={['/projects/project/generation']}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <Routes>
              <Route
                path="/projects/:id/generation"
                element={<GenerationPage />}
              />
              <Route
                path="/projects/:id/processes"
                element={<h1>Processes</h1>}
              />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('button', { name: '生成・再生成を適用' }),
    ).toBeDisabled()
    fireEvent.change(
      screen.getByRole('combobox', { name: /利用するテンプレート版/ }),
      { target: { value: 'template' } },
    )
    fireEvent.change(
      screen.getByRole('combobox', { name: /編集値の上書き方針/ }),
      { target: { value: 'preserve-manual' } },
    )
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '試算・差分表示' }),
      ).toBeEnabled(),
    )
    fireEvent.click(screen.getByRole('button', { name: '試算・差分表示' }))
    await waitFor(() => expect(trialGeneration).toHaveBeenCalled())
    expect(update).not.toHaveBeenCalled()
    expect(await screen.findByText(/工程種別が未設定/)).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: '受注番号' }), {
      target: { value: 'changed' },
    })
    expect(
      screen.getByRole('button', { name: '生成・再生成を適用' }),
    ).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: '受注番号' }), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: '生成・再生成を適用' }))
    expect(
      screen.getByText(
        '1件の工程変更を申請します。承認後に工程一覧に反映されます。',
      ),
    ).toBeVisible()
    fireEvent.change(screen.getByRole('textbox', { name: /適用理由/ }), {
      target: { value: 'Ready' },
    })
    fireEvent.click(screen.getByRole('button', { name: '確認' }))
    await waitFor(() =>
      expect(applyGeneration).toHaveBeenCalledWith(
        expect.objectContaining({ previewId: 'preview', reason: 'Ready' }),
      ),
    )
    expect(await screen.findByText('Processes')).toBeInTheDocument()
  })
  it('renders template-defined controls and real persisted trial provenance without changing canonical data', async () => {
    const api = createStubApi({
      databaseName: `generation-page-${crypto.randomUUID()}`,
    })
    const trial = vi.spyOn(api, 'trialGeneration')
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const view = render(
      <MemoryRouter initialEntries={['/projects/project-1/generation']}>
        <QueryClientProvider client={queryClient}>
          <ApiProvider api={api}>
            <Routes>
              <Route
                path="/projects/:id/generation"
                element={<GenerationPage />}
              />
            </Routes>
          </ApiProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    try {
      const before = await api.list('processes', { projectId: 'project-1' })
      fireEvent.change(
        await screen.findByRole('combobox', { name: /利用するテンプレート版/ }),
        { target: { value: 'template-standard' } },
      )
      expect(screen.getByRole('spinbutton', { name: /台数/ })).toHaveValue(1)
      fireEvent.change(screen.getByLabelText('機種（標準）'), {
        target: { value: 'A-100' },
      })
      fireEvent.change(screen.getByLabelText('機種（テンプレート）'), {
        target: { value: 'B-200' },
      })
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: '試算・差分表示' }),
        ).toBeEnabled(),
      )
      fireEvent.change(
        screen.getByRole('combobox', { name: /編集値の上書き方針/ }),
        { target: { value: 'preserve-manual' } },
      )
      fireEvent.click(screen.getByRole('button', { name: '試算・差分表示' }))
      await waitFor(() => expect(trial).toHaveBeenCalled())
      await trial.mock.results[0].value
      const allocation = await screen.findByRole('table', { name: '配分結果' })
      expect(allocation).not.toHaveTextContent('generated-')
      for (const name of [
        'GEN-1 準備 5.3 0',
        'GEN-2 製作 5.3 0',
        'GEN-3 検証 5.4 0.1',
      ]) {
        expect(within(allocation).getByRole('row', { name })).toBeVisible()
      }
      expect(screen.getByText('配分合計').nextElementSibling).toHaveTextContent(
        /^16$/,
      )
      fireEvent.click(
        (await screen.findAllByRole('button', { name: '追加' }))[0],
      )
      expect(
        await screen.findByText('baseEffort * multiplier'),
      ).toBeInTheDocument()
      for (const [label, value] of [
        ['機種（標準）', 'A-100'],
        ['機種（テンプレート）', 'B-200'],
      ]) {
        const cell = await screen.findByRole('cell', { name: label })
        expect(cell.closest('tr')).toHaveTextContent(value)
      }
      expect(
        (await api.list('processes', { projectId: 'project-1' })).items,
      ).toEqual(before.items)
    } finally {
      view.unmount()
      queryClient.clear()
      await api.dispose()
    }
  })
})
