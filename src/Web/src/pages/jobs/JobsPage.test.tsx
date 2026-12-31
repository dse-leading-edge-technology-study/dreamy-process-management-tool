import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import ExcelJS from 'exceljs'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import JobsPage from './JobsPage'
import { ApiError } from '../../shared/api'
const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function renderPage(
  api: ReturnType<typeof createStubApi>,
  route = '/jobs?projectId=project-1',
) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[route]}>
          <JobsPage />
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
}
describe('job controls', () => {
  it('sorts by the displayed row count before paginating jobs', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    renderPage(api)
    const count = await screen.findByRole('button', { name: '件数' })
    await userEvent.click(count)
    await userEvent.click(count)
    await screen.findByRole('cell', { name: '1' })
    expect(list).toHaveBeenCalledWith(
      'jobs',
      expect.objectContaining({
        sort: 'rowCount',
        direction: 'desc',
        cursor: undefined,
      }),
      expect.anything(),
    )
    expect(
      within(screen.getAllByRole('row')[1]).getByRole('cell', { name: '1' }),
    ).toBeVisible()
    expect(count.closest('th')).toHaveAttribute('aria-sort', 'descending')
  })

  it('opens an authorized related document from jobId and closes without reopening on filter', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { attachmentScan: 'pending' },
    })
    clients.push(api)
    await api.savePreferences({
      ...(await api.getPreferences()),
      dateFormat: 'dd/MM/yyyy',
    })
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      name: '関連設計書',
      content: btoa('document bytes'),
      fileName: 'related.txt',
      mediaType: 'text/plain',
      contentEncoding: 'base64',
      issuedAt: '2026-11-26',
      issueInfo: '承認済み図面',
      idempotencyKey: crypto.randomUUID(),
    })
    renderPage(
      api,
      `/jobs?projectId=project-1&jobId=${encodeURIComponent(job.id)}`,
    )
    const user = userEvent.setup()
    const dialog = await screen.findByRole('dialog', { name: '処理詳細' })
    await within(dialog).findByRole('heading', { name: '関連設計書' })
    expect(
      within(dialog).getByRole('button', { name: 'ダウンロード' }),
    ).toBeDisabled()
    expect(within(dialog).getByText('検査中')).toBeInTheDocument()
    expect(within(dialog).getByText('26/11/2026')).toBeInTheDocument()
    expect(within(dialog).getByText('承認済み図面')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '戻る' }))
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('uploads real workbook, previews without changing processes and applies explicitly', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const commit = vi.spyOn(api, 'commitImport')
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('metadata').addRow(['templateVersion', '1'])
    const sheet = workbook.addWorksheet('processes')
    sheet.addRows([
      [
        'id',
        'version',
        'action',
        'code',
        'name',
        'startDate',
        'endDate',
        'effort',
      ],
      ['ID', '版', '操作', '番号', '名称', '開始', '完了', '工数'],
      [
        null,
        null,
        'create',
        '00009',
        '取込された工程',
        '2026-12-01',
        '2026-12-02',
        0,
      ],
    ])
    const bytes = await workbook.xlsx.writeBuffer()
    const file = new File([bytes], 'input.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes })
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '新規取込' }))
    await user.upload(
      screen.getByLabelText('取込ファイル（.xlsx）', {
        selector: 'input[type=file]',
      }),
      file,
    )
    await user.click(screen.getByRole('button', { name: 'アップロード・検証' }))
    await screen.findByRole('heading', { name: '取込プレビュー' })
    expect((await api.list('processes', { search: '00009' })).total).toBe(0)
    expect(commit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '確定・申請' }))
    await waitFor(() => expect(commit).toHaveBeenCalled())
    await waitFor(async () =>
      expect((await api.list('processes', { search: '00009' })).total).toBe(1),
    )
  })
  it('blocks invalid files and leaves selected input available for correction', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const create = vi.spyOn(api, 'createImport')
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '新規取込' }))
    await user.click(screen.getByRole('button', { name: 'アップロード・検証' }))
    expect(await screen.findByText('ファイルを選択してください')).toBeVisible()
    expect(create).not.toHaveBeenCalled()
  })
  it('asks before discarding an unsent selected workbook', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '新規取込' }))
    await user.upload(
      screen.getByLabelText('取込ファイル（.xlsx）', {
        selector: 'input[type=file]',
      }),
      new File(['unsent'], 'unsent.xlsx'),
    )
    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(
      await screen.findByRole('heading', { name: '変更を破棄しますか？' }),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: '編集を続ける' }))
    expect(
      screen.getByLabelText('取込ファイル（.xlsx）', {
        selector: 'input[type=file]',
      }),
    ).toBeVisible()
  })
  it('exports selected columns as real workbook and reauthorizes the completed job download', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const create = vi.spyOn(api, 'createExport'),
      download = vi.spyOn(api, 'downloadJob')
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: vi.fn(() => 'blob:export'),
        revokeObjectURL: vi.fn(),
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '出力条件' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'actual-export',
    )
    await user.click(screen.getByRole('button', { name: /列の指定方式/ }))
    await user.click(screen.getByRole('option', { name: '列を指定' }))
    await user.click(screen.getByRole('checkbox', { name: '説明' }))
    await user.type(
      within(screen.getByRole('dialog')).getByLabelText('検索'),
      'process-1',
    )
    await user.type(
      screen.getByLabelText('開始日', {
        selector: 'input[placeholder="yyyy-MM-dd"]',
      }),
      '2026-11-01',
    )
    await user.type(
      screen.getByLabelText('終了日', {
        selector: 'input[placeholder="yyyy-MM-dd"]',
      }),
      '2026-12-31',
    )
    await user.click(screen.getByRole('button', { name: /状態$/ }))
    await user.click(screen.getByRole('option', { name: '未着手' }))
    await user.click(screen.getByRole('button', { name: '出力を開始' }))
    await screen.findByRole('heading', { name: '処理詳細' })
    await waitFor(
      () =>
        expect(
          screen.getByRole('button', { name: 'ダウンロード' }),
        ).toBeEnabled(),
      { timeout: 5000 },
    )
    await user.click(screen.getByRole('button', { name: 'ダウンロード' }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        contentEncoding: 'base64',
        locale: 'ja',
        rowCount: expect.any(Number),
      }),
    )
    const content = create.mock.calls[0][0].content
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(
      Uint8Array.from(atob(content), (character) => character.charCodeAt(0))
        .buffer,
    )
    expect(workbook.getWorksheet('processes')?.getRow(1).values).not.toEqual(
      expect.arrayContaining(['description']),
    )
    expect(workbook.getWorksheet('metadata')?.getCell('B5').value).toContain(
      'process-1',
    )
  }, 15000)
  it('keeps export inputs and requires receipt verification after an uncertain failure', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const create = vi.spyOn(api, 'createExport').mockRejectedValue(
      new ApiError({
        type: 'x',
        title: 'result-unknown',
        status: 503,
        code: 'result-unknown',
        correlationId: 'request-1',
      }),
    )
    const receipt = vi
      .spyOn(api, 'getOperationReceipt')
      .mockResolvedValue({ status: 'not-found', result: null })
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '出力条件' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'preserved',
    )
    await user.click(screen.getByRole('button', { name: '出力を開始' }))
    await waitFor(() => expect(create).toHaveBeenCalled(), { timeout: 5000 })
    await screen.findByRole('button', { name: '受付を確認' })
    expect(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
    ).toHaveValue('preserved')
    expect(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: '出力を開始' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '受付を確認' }))
    await user.click(await screen.findByRole('button', { name: '再送する' }))
    expect(receipt).toHaveBeenCalledWith(create.mock.calls[0][0].idempotencyKey)
    expect(create).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: '取消' }))
    await user.click(screen.getByRole('button', { name: '破棄' }))
  }, 15000)
  it('repairs and revalidates only failed rows without replaying the applied row', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const job = await api.createImport({
      projectId: 'project-1',
      name: 'repair-test',
      format: 'xlsx',
      idempotencyKey: 'repair-source',
      rows: [
        {
          _row: 3,
          action: 'create',
          code: '00021',
          name: 'kept',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
          effort: 0,
        },
        {
          _row: 4,
          action: 'create',
          code: '00022',
          name: '',
          startDate: '2026-12-01',
          endDate: '2026-12-02',
          effort: null,
          fixed: false,
        },
      ],
    })
    await api.commitImport(job.id, job.version)
    const retry = vi.spyOn(api, 'retryJob')
    renderPage(api)
    const user = userEvent.setup()
    const row = (await screen.findByText('repair-test')).closest('tr')!
    await user.click(within(row).getByRole('button', { name: '失敗行を修正' }))
    await user.click(
      await screen.findByRole('button', { name: '失敗行を修正' }),
    )
    await user.type(screen.getByLabelText('名称 (4)'), 'repaired')
    await user.type(screen.getByLabelText('工数 (4)'), '0')
    await user.click(screen.getByRole('button', { name: /固定 \(4\)/ }))
    await user.click(screen.getByRole('option', { name: 'true' }))
    await user.click(screen.getByRole('button', { name: '失敗行を再検証' }))
    await waitFor(() => expect(retry).toHaveBeenCalled())
    expect(retry.mock.calls[0][3]).toEqual([
      expect.objectContaining({
        _row: 4,
        name: 'repaired',
        effort: 0,
        fixed: true,
      }),
    ])
    await user.click(await screen.findByRole('button', { name: '確定・申請' }))
    await waitFor(async () =>
      expect((await api.list('processes', { search: '0002' })).total).toBe(2),
    )
  })
  it('closes a linked job detail when the filter applies another project', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { attachmentScan: 'pending' },
    })
    clients.push(api)
    const job = await api.uploadAttachment({
      projectId: 'project-1',
      name: '関連設計書',
      content: btoa('document bytes'),
      fileName: 'related.txt',
      mediaType: 'text/plain',
      contentEncoding: 'base64',
      idempotencyKey: crypto.randomUUID(),
    })
    renderPage(
      api,
      `/jobs?projectId=project-1&jobId=${encodeURIComponent(job.id)}`,
    )
    await screen.findByRole('dialog', { name: '処理詳細' })
    fireEvent.click(screen.getByRole('button', { name: /案件/, hidden: true }))
    fireEvent.click(
      await within(
        await screen.findByRole('listbox', { hidden: true }),
      ).findByRole('option', { name: '物流ライン構築', hidden: true }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: '絞り込む', hidden: true }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: '処理詳細' }),
      ).not.toBeInTheDocument(),
    )
  })
  it('keeps the project context out of filters and preserves it when clearing', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    function Location() {
      return <output data-testid="location">{useLocation().search}</output>
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/jobs?projectId=project-1']}>
            <Location />
            <JobsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: /状態$/, expanded: false }),
    )
    await user.click(await screen.findByRole('option', { name: '失敗' }))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('status=failed'),
    )
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        /^\?projectId=project-1$/,
      ),
    )
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
  })
  it('restores every filter control from history when the project changes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    function Back() {
      const navigate = useNavigate()
      return <button onClick={() => navigate(-1)}>history back</button>
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter
            initialEntries={[
              '/jobs?projectId=project-2&status=failed',
              '/jobs?projectId=project-1',
            ]}
            initialIndex={1}
          >
            <Back />
            <JobsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    expect(
      screen.getByRole('button', { name: /状態$/, expanded: false }),
    ).not.toHaveTextContent('失敗')
    await user.click(screen.getByRole('button', { name: 'history back' }))
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /状態$/, expanded: false }),
      ).toHaveTextContent('失敗'),
    )
  })
  it.each(['新規取込', '出力条件'])(
    'shows the selected project in the %s dialog when it is on a later project page',
    async (opener) => {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      const list = api.list.bind(api)
      const target = await api.get('projects', 'project-2')
      vi.spyOn(api, 'list').mockImplementation(
        async (resource, filters, signal) => {
          if (resource !== 'projects') return list(resource, filters, signal)
          const all = await list('projects', undefined, signal)
          return filters?.cursor
            ? { ...all, items: [target], nextCursor: null }
            : {
                ...all,
                items: all.items.filter((row) => row.id !== target.id),
                nextCursor: 'next',
              }
        },
      )
      renderPage(api, '/jobs?projectId=project-2')
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: opener }))
      const dialog = await screen.findByRole('dialog')
      await waitFor(() => expect(dialog).toHaveTextContent(target.names.ja))
    },
  )
  it('ignores an export that finishes after history changes the project', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const createExport = api.createExport.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const create = vi
      .spyOn(api, 'createExport')
      .mockImplementation(async (input) => {
        await gate
        return createExport(input)
      })
    function Back() {
      const navigate = useNavigate()
      return <button onClick={() => navigate(-1)}>history back</button>
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter
            initialEntries={[
              '/jobs?projectId=project-2',
              '/jobs?projectId=project-1',
            ]}
            initialIndex={1}
          >
            <Back />
            <JobsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '出力条件' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'late-export',
    )
    await user.click(screen.getByRole('button', { name: '出力を開始' }))
    await waitFor(() => expect(create).toHaveBeenCalled())
    fireEvent.click(
      screen.getByRole('button', { name: 'history back', hidden: true }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    release()
    await waitFor(async () =>
      expect(
        (await api.list('jobs', { projectId: 'project-1' })).items.some(
          (job) => job.name === 'late-export',
        ),
      ).toBe(true),
    )
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(
      screen.queryByRole('heading', { name: '処理詳細' }),
    ).not.toBeInTheDocument()
  })
  it('keeps a reopened export dialog when an earlier export finishes late', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const createExport = api.createExport.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const create = vi
      .spyOn(api, 'createExport')
      .mockImplementation(async (input) => {
        await gate
        return createExport(input)
      })
    function Back() {
      const navigate = useNavigate()
      return (
        <>
          <button onClick={() => navigate(-1)}>history back</button>
          <button onClick={() => navigate(1)}>history forward</button>
        </>
      )
    }
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    render(
      <QueryClientProvider client={queryClient}>
        <ApiProvider api={api}>
          <MemoryRouter
            initialEntries={[
              '/jobs?projectId=project-2',
              '/jobs?projectId=project-1',
            ]}
            initialIndex={1}
          >
            <Back />
            <JobsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '出力条件' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'late-export',
    )
    await user.click(screen.getByRole('button', { name: '出力を開始' }))
    await waitFor(() => expect(create).toHaveBeenCalled())
    fireEvent.click(
      screen.getByRole('button', { name: 'history back', hidden: true }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'history forward', hidden: true }),
    )
    await user.click(await screen.findByRole('button', { name: '出力条件' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'draft-export',
    )
    invalidate.mockClear()
    release()
    await waitFor(async () =>
      expect(
        (await api.list('jobs', { projectId: 'project-1' })).items.some(
          (job) => job.name === 'late-export',
        ),
      ).toBe(true),
    )
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
    ).toHaveValue('draft-export')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workspace'] })
  })
  it.each(['新規取込', '出力条件'])(
    'closes the %s dialog when history changes the project',
    async (opener) => {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      function Back() {
        const navigate = useNavigate()
        return <button onClick={() => navigate(-1)}>history back</button>
      }
      render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ApiProvider api={api}>
            <MemoryRouter
              initialEntries={[
                '/jobs?projectId=project-2',
                '/jobs?projectId=project-1',
              ]}
              initialIndex={1}
            >
              <Back />
              <JobsPage />
            </MemoryRouter>
          </ApiProvider>
        </QueryClientProvider>,
      )
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: opener }))
      expect(await screen.findByRole('dialog')).toBeVisible()
      fireEvent.click(
        screen.getByRole('button', { name: 'history back', hidden: true }),
      )
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
    },
  )
  it('drops a pending keyword when the project changes before the debounce fires', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    function Switch() {
      const navigate = useNavigate()
      return (
        <button onClick={() => navigate('/jobs?projectId=project-2')}>
          switch project
        </button>
      )
    }
    function CurrentSearch() {
      return <output aria-label="current search">{useLocation().search}</output>
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/jobs?projectId=project-1']}>
            <Switch />
            <CurrentSearch />
            <JobsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('検索'), 'job')
    await user.click(screen.getByRole('button', { name: 'switch project' }))
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(screen.getByLabelText('検索')).toHaveValue('')
    expect(screen.getByLabelText('current search')).toHaveTextContent(
      /^\?projectId=project-2$/,
    )
  })
  it('filters jobs by project/type/state then resets and refreshes the list', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    renderPage(api)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('検索'), 'job')
    await user.click(screen.getByRole('button', { name: /案件/ }))
    await user.click(
      await screen.findByRole('option', { name: '物流ライン構築' }),
    )
    await user.click(
      screen.getByRole('button', { name: /処理種別/, expanded: false }),
    )
    await user.click(screen.getByRole('option', { name: '出力' }))
    await user.click(
      screen.getByRole('button', { name: /状態$/, expanded: false }),
    )
    await user.click(screen.getByRole('option', { name: '失敗' }))
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(list).toHaveBeenCalledWith(
      'jobs',
      expect.objectContaining({
        projectId: 'project-2',
        status: 'failed',
        search: 'job',
      }),
      expect.anything(),
    )
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    await user.click(screen.getByRole('button', { name: '最新の情報に更新' }))
    expect(screen.getByLabelText('検索')).toHaveValue('')
  })
  it('keeps filters cleared when reset happens before the keyword debounce fires', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    renderPage(api)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('検索'), 'job')
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    list.mockClear()
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(screen.getByLabelText('検索')).toHaveValue('')
    expect(list).not.toHaveBeenCalledWith(
      'jobs',
      expect.objectContaining({ search: 'job' }),
      expect.anything(),
    )
  })
  it('shows field-and-row errors from actual workbook content and allows getting the blank template', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const create = vi.spyOn(api, 'createImport')
    const workbook = new ExcelJS.Workbook()
    workbook.addWorksheet('metadata').addRow(['templateVersion', '1'])
    workbook.addWorksheet('processes').addRows([
      [
        'id',
        'version',
        'action',
        'code',
        'name',
        'startDate',
        'endDate',
        'effort',
      ],
      ['ID', '版', '操作', '番号', '名称', '開始', '完了', '工数'],
      [null, null, 'create', '001', '', 'bad', '2026-12-01', 'not-number'],
    ])
    const file = new File(['real workbook'], 'errors.xlsx')
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => workbook.xlsx.writeBuffer(),
    })
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:template'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '新規取込' }))
    await user.type(
      screen.getByLabelText('処理名', {
        selector: 'input, select, textarea',
      }),
      'row-errors',
    )
    await user.click(
      await within(screen.getByRole('dialog', { name: '新規取込' })).findByRole(
        'button',
        { name: /東工場 生産ライン更新.*案件/ },
      ),
    )
    await user.click(
      await screen.findByRole('option', { name: '物流ライン構築' }),
    )
    await user.click(screen.getByRole('button', { name: /テンプレート版/ }))
    await user.click(
      screen.getByRole('option', { name: '工程テンプレート v1' }),
    )
    await user.click(screen.getByRole('button', { name: 'テンプレートを取得' }))
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled())
    await user.upload(
      screen.getByLabelText('取込ファイル（.xlsx）', {
        selector: 'input[type=file]',
      }),
      file,
    )
    await user.click(screen.getByRole('button', { name: 'アップロード・検証' }))
    expect(await screen.findByText('数値を入力してください')).toBeVisible()
    expect(screen.getByText('日付を確認してください')).toBeVisible()
    expect(create).not.toHaveBeenCalled()
  })
  it('reports corrupted workbook contents without submitting or discarding the file', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    renderPage(api)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: '新規取込' }))
    const file = new File(['corrupt'], 'corrupt.xlsx')
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode('corrupt').buffer,
    })
    await user.upload(
      screen.getByLabelText('取込ファイル（.xlsx）', {
        selector: 'input[type=file]',
      }),
      file,
    )
    await user.click(screen.getByRole('button', { name: 'アップロード・検証' }))
    expect(
      await screen.findByText(
        'Excel ファイルを読み込めません。内容と形式を確認してください',
      ),
    ).toBeVisible()
  })
  it('reloads a conflicting row revision, keeps repairs through uncertain retry, and requests approval for changed dates', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const process = await api.get('processes', 'process-1-3')
    const job = await api.createImport({
      projectId: 'project-1',
      name: 'conflicting-row',
      format: 'xlsx',
      idempotencyKey: 'conflicting-row',
      rows: [
        {
          id: process.id,
          _row: 7,
          version: 0,
          action: 'update',
          code: process.code,
          name: 'edited',
          startDate: process.startDate,
          endDate: process.endDate,
          effort: null,
        },
      ],
    })
    await api.commitImport(job.id, job.version)
    const retry = vi.spyOn(api, 'retryJob').mockRejectedValueOnce(
      new ApiError({
        type: 'x',
        title: 'result-unknown',
        status: 503,
        code: 'result-unknown',
        correlationId: 'repair-operation',
      }),
    )
    const receipt = vi
      .spyOn(api, 'getOperationReceipt')
      .mockResolvedValue({ status: 'not-found', result: null })
    renderPage(api)
    const user = userEvent.setup()
    const row = (await screen.findByText('conflicting-row')).closest('tr')!
    await user.click(within(row).getByRole('button', { name: '検証結果' }))
    await user.click(
      await screen.findByRole('button', { name: '失敗行を修正' }),
    )
    await user.click(screen.getByRole('button', { name: '最新の更新版を取得' }))
    await waitFor(() =>
      expect(screen.getByLabelText('更新版 (7)')).toHaveValue(process.version),
    )
    await user.clear(screen.getByLabelText('開始日 (7)'))
    await user.type(screen.getByLabelText('開始日 (7)'), '2026-12-01')
    await user.clear(screen.getByLabelText('完了日 (7)'))
    await user.type(screen.getByLabelText('完了日 (7)'), '2026-12-04')
    await user.click(screen.getByRole('button', { name: '戻る' }))
    await user.click(screen.getByRole('button', { name: '編集を続ける' }))
    await user.click(screen.getByRole('button', { name: '失敗行を再検証' }))
    await screen.findByRole('button', { name: '受付を確認' })
    expect(screen.getByLabelText('開始日 (7)')).toHaveValue('2026-12-01')
    await user.click(screen.getByRole('button', { name: '受付を確認' }))
    await user.click(await screen.findByRole('button', { name: '再送する' }))
    await user.click(screen.getByRole('button', { name: '失敗行を再検証' }))
    await user.click(await screen.findByRole('button', { name: '確定・申請' }))
    await screen.findByRole('link', { name: '承認待ち' })
    expect((await api.get('processes', process.id)).startDate).toBe(
      process.startDate,
    )
    expect(receipt).toHaveBeenCalled()
    expect(retry).toHaveBeenCalledTimes(2)
  })
  it('reprocesses only the failed export job and prevents revoked result downloads', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const create = vi.spyOn(api, 'createExport')
    vi.spyOn(api, 'downloadJob').mockRejectedValue(
      new ApiError({
        type: 'x',
        title: 'forbidden',
        status: 403,
        code: 'forbidden',
        correlationId: 'download-denied',
      }),
    )
    renderPage(api)
    const user = userEvent.setup()
    const row = (await screen.findByRole('cell', { name: '失敗' })).closest(
      'tr',
    )!
    await user.click(within(row).getByRole('button', { name: '処理詳細' }))
    expect(
      await screen.findByRole('button', { name: 'ダウンロード' }),
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '失敗単位を再処理' }))
    await user.click(await screen.findByRole('button', { name: '出力を開始' }))
    await waitFor(() => expect(create).toHaveBeenCalled())
    await waitFor(
      () =>
        expect(
          screen.getByRole('button', { name: 'ダウンロード' }),
        ).toBeEnabled(),
      { timeout: 5000 },
    )
    await user.click(screen.getByRole('button', { name: 'ダウンロード' }))
    expect(
      await screen.findByText('操作権限がありません (download-denied)'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: '再試行' }))
    await user.click(screen.getByRole('button', { name: '戻る' }))
  })
})
