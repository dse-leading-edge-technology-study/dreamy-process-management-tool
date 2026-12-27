import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import { exportSummary, downloadFile } from '../../features/documents/exports'
import SummaryPage from './SummaryPage'
import { i18n, registerNamespace } from '../../shared/i18n'
import { namespace, ja, en } from './messages'

vi.mock('../../features/documents/exports', () => ({
  exportSummary: vi.fn(async () => ({
    blob: new Blob(['test']),
    content: 'dGVzdA==',
    fileName: 'summary.xlsx',
    mediaType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })),
  decodeDownload: vi.fn(
    (file: { content: string; fileName: string; mediaType: string }) => ({
      ...file,
      blob: new Blob(['test']),
    }),
  ),
  downloadFile: vi.fn(),
}))
const clients: ReturnType<typeof createStubApi>[] = []
beforeEach(async () => {
  registerNamespace(namespace, { ja, en })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  vi.useRealTimers()
  vi.clearAllMocks()
  for (const api of clients.splice(0)) await api.dispose()
})
describe('summary preferences and export', () => {
  it('keeps the process table caption available to assistive technology only', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const table = await screen.findByRole('table', { name: '工程一覧' })
    expect(
      within(table).getByText('工程一覧', { selector: 'caption' }),
    ).toHaveClass(/visuallyHiddenCaption/)
  })

  it('explains how to show fields when inquiry information is empty', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const inquiry = await screen.findByRole('heading', {
      name: '引合情報',
    })
    expect(
      within(inquiry.closest('section')!).getByText(
        '表示する項目がありません。表示項目・警告から選択できます。',
      ),
    ).toBeVisible()
  })

  it('keeps setting labels concise and distinguishes same-named attributes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const getMetadata = api.getProjectMetadata.bind(api)
    vi.spyOn(api, 'getProjectMetadata').mockImplementation(async (id) => ({
      ...(await getMetadata(id)),
      attributes: [
        {
          id: 'order-number',
          names: { ja: '受注番号', en: 'Order numbers' },
          type: 'text',
          required: false,
          editable: true,
          searchable: true,
          defaultValue: null,
        },
      ],
    }))
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    const dialog = screen.getByRole('dialog')
    const standard = within(dialog).getAllByRole('checkbox', {
      name: '受注情報: 受注番号',
    })
    const attribute = within(dialog).getAllByRole('checkbox', {
      name: '受注情報: 受注番号（属性）',
    })
    expect(standard).toHaveLength(1)
    expect(attribute).toHaveLength(1)
    expect(
      within(standard[0].closest('label')!).getByText('受注番号'),
    ).toBeVisible()
    expect(
      within(attribute[0].closest('label')!).getByText('受注番号（属性）'),
    ).toBeVisible()
  })

  it('keeps deep process names available and aligned in a narrow name column', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const preferences = await api.getPreferences()
    const list = api.list.bind(api)
    const result = await list('processes', {
      projectId: 'project-1',
      limit: 10000,
    })
    const sample = result.items[0]
    const deepName = '最深階層の工程名が長くても詳細を確認できる工程'
    const hierarchy = Array.from({ length: 10 }, (_, index) => ({
      ...sample,
      id: `nested-${index + 1}`,
      parentId: index === 0 ? null : `nested-${index}`,
      names: {
        ja: index === 9 ? deepName : `階層 ${index + 1}`,
        en: `Level ${index + 1}`,
      },
    }))
    const nestedProcesses = [
      ...hierarchy,
      {
        ...hierarchy[9],
        id: 'nested-short-sibling',
        names: { ja: '短い工程', en: 'Short process' },
      },
    ]
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        const page = await list(resource, query, signal)
        return resource === 'processes'
          ? {
              ...page,
              items: nestedProcesses,
              total: nestedProcesses.length,
              nextCursor: null,
            }
          : page
      },
    )
    await api.savePreferences({
      ...preferences,
      summaryLayout: {
        sections: [
          'orderInfo',
          'inquiryInfo',
          'processes',
          'indicators',
          'warnings',
          'attributes',
          'milestones',
          'issues',
        ],
        orderFields: ['customer', 'orderNumbers', 'status'],
        inquiryFields: [],
        processDepth: 0,
      },
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const table = await screen.findByRole('table', { name: '工程一覧' })
    const childLink = within(table).getByRole('link', {
      name: deepName,
    })
    expect(childLink).toBeVisible()
    const childIndent = childLink
      .closest('td')
      ?.querySelector<HTMLElement>('[aria-hidden="true"]')
    const parentIndent = within(table)
      .getByRole('link', { name: '階層 9' })
      .closest('td')
      ?.querySelector<HTMLElement>('[aria-hidden="true"]')
    const shortSiblingIndent = within(table)
      .getByRole('link', { name: '短い工程' })
      .closest('td')
      ?.querySelector<HTMLElement>('[aria-hidden="true"]')
    expect(childIndent).toHaveStyle({ width: '144px', flexShrink: '0' })
    const childIndentWidth = Number.parseFloat(childIndent?.style.width ?? '0')
    expect(childIndentWidth).toBe(
      Number.parseFloat(parentIndent?.style.width ?? '0') + 16,
    )
    expect(childIndentWidth).toBe(
      Number.parseFloat(shortSiblingIndent?.style.width ?? '0'),
    )
    const cell = childLink.closest('td')!
    expect(cell).toHaveAttribute('data-kind', 'name')
    Object.defineProperties(childLink, {
      scrollWidth: { configurable: true, value: 120 },
      clientWidth: { configurable: true, value: 20 },
    })
    fireEvent.focus(childLink)
    expect(screen.getByRole('tooltip')).toHaveTextContent(deepName)
  })

  it('translates concise setting labels and empty-field guidance into English', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    await i18n.changeLanguage('en')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const inquiry = await screen.findByRole('heading', {
      name: 'Inquiry information',
    })
    expect(
      within(inquiry.closest('section')!).getByText(
        'No fields are selected. Choose fields in Indicators / alerts.',
      ),
    ).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: 'Indicators / alerts' }),
    )
    expect(
      screen.getByRole('checkbox', {
        name: 'Order information: Order numbers',
      }),
    ).toBeInTheDocument()
  })

  it('pages a large process overview and resets the page when depth changes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = api.list.bind(api)
    const sample = (await list('processes', { projectId: 'project-1' }))
      .items[0]
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        const result = await list(resource, query, signal)
        return resource === 'processes'
          ? {
              ...result,
              items: Array.from({ length: 121 }, (_, index) => ({
                ...sample,
                id: `page-${index}`,
                parentId: null,
                names: { ja: `工程 ${index}`, en: `Process ${index}` },
              })),
              total: 121,
              nextCursor: null,
            }
          : result
      },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('link', { name: '工程 0' })).toBeVisible()
    expect(
      screen.queryByRole('link', { name: '工程 50' }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '次へ' }))
    expect(screen.getByRole('link', { name: '工程 50' })).toBeVisible()
    expect(
      screen.queryByRole('link', { name: '工程 0' }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.selectOptions(screen.getByLabelText('工程の表示階層'), '0')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('link', { name: '工程 0' })).toBeVisible()
  })
  it('locks all settings and dismissal during save and unlocks them after failure', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const originalSave = api.savePreferences.bind(api)
    let rejectSave!: (error: Error) => void
    vi.spyOn(api, 'savePreferences').mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectSave = reject
        }),
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.selectOptions(screen.getByLabelText('工程の表示階層'), '2')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(rejectSave).toBeDefined())
    expect(screen.getByLabelText('工程の表示階層')).toBeDisabled()
    expect(
      screen.getByRole('checkbox', { name: '受注情報を表示' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('checkbox', { name: '受注情報: 顧客' }),
    ).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: '進捗' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    rejectSave(new Error('offline'))
    await waitFor(() =>
      expect(screen.getByLabelText('工程の表示階層')).toBeEnabled(),
    )
    expect(screen.getByLabelText('工程の表示階層')).toHaveValue('2')
    vi.mocked(api.savePreferences).mockImplementation(originalSave)
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect((await api.getPreferences()).summaryLayout?.processDepth).toBe(2)
  })
  it('retries metadata loading instead of presenting incomplete fields', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const getMetadata = api.getProjectMetadata.bind(api)
    let fail = true
    vi.spyOn(api, 'getProjectMetadata').mockImplementation(async (id) => {
      if (fail) throw new Error('offline')
      return getMetadata(id)
    })
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    expect(
      screen.queryByRole('heading', { name: '受注情報' }),
    ).not.toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(
      await screen.findByRole('heading', { name: '受注情報' }),
    ).toBeVisible()
  })
  it('retries process loading errors and distinguishes an empty process list', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = api.list.bind(api)
    let fail = true
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        if (resource === 'processes' && fail) throw new Error('offline')
        const result = await list(resource, query, signal)
        return resource === 'processes'
          ? { ...result, items: [], total: 0, nextCursor: null }
          : result
      },
    )
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    expect(screen.queryByText('工程はありません')).not.toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByText('工程はありません')).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '工程一覧を表示' }),
    )
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: '工程一覧' }),
    ).not.toBeInTheDocument()
  })
  it('displays selected custom inquiry attributes and preserves other updated layout settings', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const getMetadata = api.getProjectMetadata.bind(api)
    vi.spyOn(api, 'getProjectMetadata').mockImplementation(async (id) => ({
      ...(await getMetadata(id)),
      attributes: [
        {
          id: 'inquiry-number',
          names: { ja: '引合番号', en: 'Inquiry number' },
          type: 'text',
          required: false,
          editable: true,
          searchable: true,
          defaultValue: null,
        },
      ],
    }))
    const getSummary = api.getProjectSummary.bind(api)
    vi.spyOn(api, 'getProjectSummary').mockImplementation(
      async (id, signal) => {
        const summary = await getSummary(id, signal)
        return {
          ...summary,
          project: {
            ...summary.project,
            attributes: {
              ...summary.project.attributes,
              'inquiry-number': 'INQ-123',
            },
          },
        }
      },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', {
        name: '引合情報: 引合番号（属性）',
      }),
    )
    const latest = await api.getPreferences()
    await api.savePreferences({
      ...latest,
      summaryLayout: {
        sections: ['orderInfo', 'inquiryInfo', 'processes'],
        orderFields: ['status'],
        inquiryFields: [],
        processDepth: 2,
      },
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    const inquiry = screen
      .getByRole('heading', { name: '引合情報' })
      .closest('section')!
    expect(within(inquiry).getByText('INQ-123')).toBeVisible()
    const saved = (await api.getPreferences()).summaryLayout!
    expect(saved.orderFields).toEqual(['status'])
    expect(saved.processDepth).toBe(2)
    expect(saved.inquiryFields).toEqual(['attribute:inquiry-number'])
  })
  it('preserves independent section changes made by another session', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '引合情報を表示' }),
    )
    const latest = await api.getPreferences()
    await api.savePreferences({
      ...latest,
      summaryLayout: {
        sections: [
          'orderInfo',
          'inquiryInfo',
          'processes',
          'warnings',
          'attributes',
          'milestones',
          'issues',
        ],
        orderFields: ['customer', 'orderNumbers', 'status'],
        inquiryFields: [],
        processDepth: 1,
      },
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect((await api.getPreferences()).summaryLayout?.sections).not.toContain(
      'indicators',
    )
    expect((await api.getPreferences()).summaryLayout?.sections).not.toContain(
      'inquiryInfo',
    )
  })
  it('configures overview sections, fields and process depth and restores them after reopening', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole('heading', { name: '受注情報' }),
    ).toBeVisible()
    expect(screen.getByRole('heading', { name: '引合情報' })).toBeVisible()
    expect(screen.getByRole('heading', { name: '工程一覧' })).toBeVisible()
    const processes = (
      await api.list('processes', { projectId: 'project-1', limit: 10000 })
    ).items
    const root = processes.find((process) => !process.parentId)!
    const child = processes.find((process) => process.parentId === root.id)!
    expect(screen.getByRole('link', { name: root.names.ja })).toHaveAttribute(
      'href',
      `/projects/project-1/processes/${root.id}`,
    )
    expect(
      screen.queryByRole('link', { name: child.names.ja }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '引合情報を表示' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '受注情報: 顧客' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '受注情報: 進捗率' }),
    )
    await userEvent.selectOptions(screen.getByLabelText('工程の表示階層'), '2')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: '引合情報' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('顧客')).not.toBeInTheDocument()
    const order = screen
      .getByRole('heading', { name: '受注情報' })
      .closest('section')!
    // Unset progress must not fall back to the project's stored 42%.
    expect(
      within(order).getByText('進捗率').nextElementSibling,
    ).toHaveTextContent('—')
    expect(screen.getByRole('link', { name: child.names.ja })).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: '引合情報を表示' }),
    )
    await userEvent.selectOptions(screen.getByLabelText('工程の表示階層'), '0')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(
      await screen.findByRole('heading', { name: '引合情報' }),
    ).toBeVisible()
    expect((await api.getPreferences()).summaryLayout?.processDepth).toBe(0)
  })
  it('uses the saved progress display settings for the overview', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const milestone = await api.get('processes', 'process-1-5')
    await api.update('processes', milestone.id, {
      version: milestone.version,
      effort: 0,
    })
    const leaf = await api.get('processes', 'process-1-3')
    await api.update('processes', leaf.id, {
      version: leaf.version,
      progress: 50,
    })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('16.66')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Excel 出力' }))
    await waitFor(() => expect(downloadFile).toHaveBeenCalledOnce())
    expect(vi.mocked(exportSummary).mock.calls[0][1]).toMatchObject({
      progress: 800 / 48,
      plannedEffort: 48,
      remainingEffort: 40,
    })
    expect((await api.get('projects', 'project-1')).progress).toBe(42)
  })
  it('preserves externally updated alert settings when only indicators were edited', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(screen.getByRole('checkbox', { name: '進捗' }))
    const latest = await api.getPreferences()
    await api.savePreferences({ ...latest, summaryAlerts: ['dependency'] })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect((await api.getPreferences()).summaryAlerts).toEqual(['dependency'])
  })
  it('does not reveal a revoked project and can retry after access is restored', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: [] },
    })
    clients.push(api)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    expect(
      screen.queryByRole('button', { name: 'Excel 出力' }),
    ).not.toBeInTheDocument()
    api.setScenario({ projectIds: ['project-1'] })
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByRole('heading', { name: '概要' })).toBeVisible()
  })
  it('exports full authorized data independently of collapsed or hidden indicators after job reauthorization', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      summaryMetrics: [],
      summaryAlerts: [],
    })
    const project = await api.get('projects', 'project-1')
    const createExport = vi.spyOn(api, 'createExport')
    const downloadJob = vi.spyOn(api, 'downloadJob')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    for (const path of ['wbs', 'processes', 'gantt', 'capacity', 'versions']) {
      expect(
        document.querySelector(`a[href="/projects/${project.id}/${path}"]`),
      ).toBeNull()
    }
    expect(screen.getByText('表示対象の警告なし')).toBeVisible()
    await userEvent.click(screen.getAllByRole('button', { name: '閉じる' })[0])
    await userEvent.click(screen.getByRole('button', { name: 'Excel 出力' }))
    await waitFor(() => expect(downloadFile).toHaveBeenCalledOnce())
    expect(exportSummary).toHaveBeenCalledWith(
      expect.objectContaining({ id: project.id }),
      expect.objectContaining({
        processes: expect.any(Array),
        alerts: expect.any(Array),
        wbs: expect.any(Array),
        progress: null,
        missingEffortCount: 1,
      }),
      expect.objectContaining({ locale: 'ja', format: 'xlsx' }),
    )
    expect(
      vi.mocked(exportSummary).mock.calls[0][1].processes.length,
    ).toBeGreaterThan(0)
    expect(createExport).toHaveBeenCalledWith(
      expect.objectContaining({
        contentEncoding: 'base64',
        content: 'dGVzdA==',
      }),
    )
    expect(downloadJob).toHaveBeenCalledOnce()
  })
  it('shows the unset leaf count with English pluralization', async () => {
    await i18n.changeLanguage('en')
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    // Seed leaves without effort in project-1: process-1-5 only.
    expect(
      await screen.findByText('Excludes 1 leaf process without effort'),
    ).toBeInTheDocument()
  })
  it('identifies the process, planned end and delay of each alert', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T03:00:00.000Z'))
    try {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ApiProvider api={api}>
            <MemoryRouter initialEntries={['/projects/project-1']}>
              <Routes>
                <Route path="/projects/:id" element={<SummaryPage />} />
              </Routes>
            </MemoryRouter>
          </ApiProvider>
        </QueryClientProvider>,
      )
      const process = await api.get('processes', 'process-1-3')
      const link = await screen.findByRole('link', {
        name: `${process.code} ${process.names.ja}`,
      })
      expect(link).toHaveAttribute(
        'href',
        `/projects/project-1/processes/${process.id}`,
      )
      const row = link.closest('tr')!
      expect(screen.getByRole('table', { name: '要確認' })).toContainElement(
        row,
      )
      expect(row).toHaveTextContent('納期超過')
      expect(row).toHaveTextContent('2026-11-13')
      expect(row).toHaveTextContent('7 日')
    } finally {
      vi.useRealTimers()
    }
  })
  it('removes completed delays and shows overdue processes absent from the saved alerts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-17T15:01:00Z')) // Nov 18 in Tokyo
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const row = await api.get('processes', 'process-1-3')
    await api.update('processes', row.id, {
      version: row.version,
      progress: 100,
      status: 'completed',
      actualEndDate: '2026-11-17',
    })
    const summary = await api.getProjectSummary(row.projectId)
    expect(
      summary.metrics
        .filter((metric) => ['alerts', 'delayed'].includes(metric.id))
        .map((metric) => metric.value),
    ).toEqual([2, 2])
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const warnings = within(
      await screen.findByRole('table', { name: '要確認' }),
    )
    expect(warnings.queryByRole('link', { name: /組立/ })).toBeNull()
    const late = warnings.getByRole('link', { name: /試験/ })
    expect(late.closest('tr')).toHaveTextContent('1 日')
    expect(warnings.getAllByRole('link')).toHaveLength(2)
    expect(warnings.queryByRole('link', { name: /引渡し/ })).toBeNull()
  })
  it('renders empty warnings, milestones and issues as single lines without tables', async () => {
    // An empty alert history alone is insufficient when open processes are overdue.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-01T03:00:00Z'))
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const original = api.list.bind(api)
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        const result = await original(resource, query, signal)
        return resource === 'alerts' || resource === 'wbs'
          ? { ...result, items: [], total: 0 }
          : result
      },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(
      await screen.findByText('マイルストーンはありません'),
    ).toBeInTheDocument()
    expect(screen.getByText('課題はありません')).toBeInTheDocument()
    expect(screen.getByText('表示対象の警告なし')).toBeInTheDocument()
    expect(screen.getAllByRole('table')).toHaveLength(1)
    expect(screen.getByRole('table', { name: '工程一覧' })).toBeVisible()
  })
  it('labels alerts without a process as project-level', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const original = api.list.bind(api)
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        const result = await original(resource, query, signal)
        return resource === 'alerts'
          ? {
              ...result,
              items: result.items.map((item) => ({ ...item, processId: null })),
            }
          : result
      },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const link = await screen.findByRole('link', {
      name: '案件全体 日程の確認',
    })
    expect(link).toHaveTextContent(/^案件全体$/)
    expect(link.closest('tr')).toHaveTextContent('—')
  })
  it('saves indicator visibility without altering alert rules or states', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const project = await api.get('projects', 'project-1')
    const before = (await api.list('alerts', { projectId: project.id })).items
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(
      screen.getByRole('button', { name: '表示項目・警告' }),
    )
    await userEvent.click(screen.getByRole('checkbox', { name: '進捗' }))
    await userEvent.click(screen.getByRole('checkbox', { name: '引き合い' }))
    await userEvent.click(screen.getByRole('checkbox', { name: '納期超過' }))
    await userEvent.click(screen.getByRole('checkbox', { name: '依存関係' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect((await api.getPreferences()).summaryMetrics).not.toContain(
      'progress',
    )
    expect((await api.getPreferences()).summaryMetrics).toContain('inquiry')
    expect((await api.getPreferences()).summaryAlerts).toContain('dependency')
    expect((await api.list('alerts', { projectId: project.id })).items).toEqual(
      before,
    )
  })
  it('recovers a failed download by checking the existing export receipt instead of creating another job', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const createExport = vi.spyOn(api, 'createExport')
    vi.spyOn(api, 'downloadJob').mockRejectedValueOnce(
      new Error('Download interrupted'),
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/projects/project-1']}>
            <Routes>
              <Route path="/projects/:id" element={<SummaryPage />} />
            </Routes>
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: '概要' })
    await userEvent.click(screen.getByRole('button', { name: 'PDF 出力' }))
    await screen.findByRole('heading', { name: '出力できませんでした' })
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() => expect(downloadFile).toHaveBeenCalledOnce())
    expect(createExport).toHaveBeenCalledOnce()
    expect(exportSummary).toHaveBeenCalledOnce()
  })
})
