import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../../shared/api'
import { tabClassName } from '../../shared/ui'
import { createStubApi } from '../../shared/api/stub'
import MyWorkPage from './MyWorkPage'
import { i18n, registerNamespace } from '../../shared/i18n'
import { namespace, ja, en } from './messages'

const clients: ReturnType<typeof createStubApi>[] = []
beforeEach(async () => {
  registerNamespace(namespace, { ja, en })
  await i18n.changeLanguage('ja')
})
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function Destination() {
  const location = useLocation()
  return (
    <p>
      {location.pathname}
      {location.search}
      <span>{JSON.stringify(location.state)}</span>
    </p>
  )
}
function setup(
  api = createStubApi({
    databaseName: crypto.randomUUID(),
    scenario: { projectIds: ['project-1'] },
  }),
) {
  clients.push(api)
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ApiProvider api={api}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<MyWorkPage />} />
            <Route path="*" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return api
}
describe('my work tabs and access', () => {
  it('combines process name and project filters with sortable project and planned finish columns', async () => {
    setup(createStubApi({ databaseName: crypto.randomUUID() }))
    const user = userEvent.setup()
    const search = await screen.findByRole('searchbox', { name: '工程名' })
    await user.type(search, '組立')
    const cells = (column: number) =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[column].textContent)
    expect(cells(0)).toEqual(['組立', '組立', '組立'])
    await user.click(screen.getByRole('button', { name: '案件名' }))
    const projects = cells(1)
    expect(projects).toEqual([...projects].sort((a, b) => a!.localeCompare(b!)))
    const finish = screen.getByRole('button', { name: '予定完了日' })
    await user.click(finish)
    await user.click(finish)
    expect(cells(2)).toEqual(['2026-12-18', '2026-11-13', '2026-11-13'])
    await user.click(screen.getByRole('combobox', { name: '案件' }))
    await user.click(
      await screen.findByRole('option', { name: /物流ライン構築/ }),
    )
    expect(cells(1)).toEqual(['物流ライン構築'])
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(cells(0).length).toBeGreaterThan(3)
    expect(finish.closest('th')).toHaveAttribute('aria-sort', 'descending')
  })

  it('uses the saved progress display settings for assigned processes', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1'] },
    })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    const user = (await api.getSession()).user!
    const process = (await api.list('processes', { limit: 10000 })).items.find(
      (item) =>
        item.projectId === 'project-1' &&
        item.status !== 'completed' &&
        item.assigneeIds.includes(user.id) &&
        !item.progressUnset,
    )!
    setup(api)
    const row = (
      await screen.findByRole('button', { name: process.names.ja })
    ).closest('tr')!
    expect(
      within(row).getByText(`${process.progress.toFixed(2)}%`),
    ).toBeVisible()
  })
  it('displays history using the saved date and independent twelve-hour time format', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      locale: 'en',
      dateFormat: 'dd/MM/yyyy',
      timeFormat: 'h:mm a',
      timeZone: 'UTC',
    })
    await i18n.changeLanguage('en')
    setup(api)
    const project = await api.get('projects', 'project-1')
    await userEvent.click(
      await screen.findByRole('tab', { name: 'Assigned projects' }),
    )
    await screen.findByRole('button', { name: project.names.en })
    await userEvent.click(screen.getByRole('tab', { name: 'Recently edited' }))
    const activity = (await api.list('activities')).items.find(
      (item) => item.kind === 'edited',
    )!
    const timestamp = new Date(activity.updatedAt)
    const date = `${activity.updatedAt.slice(8, 10)}/${activity.updatedAt.slice(5, 7)}/${activity.updatedAt.slice(0, 4)}`
    const hours = timestamp.getUTCHours()
    const time = `${hours % 12 || 12}:${String(timestamp.getUTCMinutes()).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`
    expect(
      within(
        screen.getByRole('button', { name: activity.title }).closest('tr')!,
      ).getByText(`${date} ${time}`),
    ).toBeVisible()
    expect((await api.get('activities', activity.id)).updatedAt).toBe(
      activity.updatedAt,
    )
  })
  it('shows separate tab contents and resumes the draft with its unsaved input', async () => {
    const api = setup()
    const project = await api.get('projects', 'project-1')
    await userEvent.click(await screen.findByRole('tab', { name: '担当案件' }))
    await screen.findByRole('button', { name: project.names.ja })
    await userEvent.click(screen.getByRole('tab', { name: '編集中' }))
    expect(screen.getByRole('tab', { name: '編集中' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    // Screen-switching tabs share the project navigation's tab style (#68).
    for (const tab of screen.getAllByRole('tab'))
      expect(tab).toHaveClass(tabClassName)
    expect(screen.getByRole('columnheader', { name: '更新日時' })).toBeVisible()
    const draft = (await api.list('activities')).items.find(
      (activity) => activity.kind === 'draft',
    )!
    await userEvent.click(screen.getByRole('button', { name: draft.title }))
    expect(
      await screen.findByText(
        '/projects/project-1/processes/process-1-3?edit=1&draft=1',
        { exact: false },
      ),
    ).toBeVisible()
    expect(
      screen.getByText(
        JSON.stringify({ activityId: draft.id, draft: draft.draft }),
      ),
    ).toBeVisible()
  })
  it('rechecks project and entity access before opening saved history', async () => {
    const api = setup()
    const project = await api.get('projects', 'project-1')
    await userEvent.click(await screen.findByRole('tab', { name: '担当案件' }))
    await screen.findByRole('button', { name: project.names.ja })
    await userEvent.click(screen.getByRole('tab', { name: '最近編集' }))
    const saved = (await api.list('activities')).items.find(
      (activity) => activity.kind === 'edited',
    )!
    api.setScenario({ projectIds: [] })
    await userEvent.click(screen.getByRole('button', { name: saved.title }))
    expect(
      await screen.findByRole('heading', { name: 'この対象を開けません' }),
    ).toBeVisible()
    expect(
      screen.queryByText('/projects/project-1/processes/process-1-3'),
    ).not.toBeInTheDocument()
    api.setScenario({ projectIds: ['project-1'] })
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(
      await screen.findByText('/projects/project-1/processes/process-1-3', {
        exact: false,
      }),
    ).toBeVisible()
  })
  it('supports keyboard tab navigation and opens viewed items without resuming a draft', async () => {
    const api = setup()
    const project = await api.get('projects', 'project-1')
    await userEvent.click(await screen.findByRole('tab', { name: '担当案件' }))
    await screen.findByRole('button', { name: project.names.ja })
    screen.getByRole('tab', { name: '担当案件' }).focus()
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('tab', { name: '最近閲覧' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: '最近閲覧' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    const viewed = (await api.list('activities')).items.find(
      (activity) => activity.kind === 'viewed',
    )!
    await userEvent.click(screen.getByRole('button', { name: viewed.title }))
    expect(
      await screen.findByText('/projects/project-1/processes/process-1-3', {
        exact: false,
      }),
    ).toBeVisible()
    expect(
      screen.queryByText('draft=1', { exact: false }),
    ).not.toBeInTheDocument()
  })
  it('retries failed collection requests without exposing stale history', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { failure: 'network' },
    })
    clients.push(api)
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter>
            <MyWorkPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    api.setScenario({})
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(await screen.findByRole('tab', { name: '担当工程' })).toBeVisible()
  })
  it('lists my processes by due date, filters them and saves progress in place', async () => {
    const api = setup()
    const session = await api.getSession()
    const all = (await api.list('processes', { limit: 10000 })).items
    const mine = all.filter(
      (item) =>
        item.projectId === 'project-1' &&
        item.status !== 'completed' &&
        item.assigneeIds.includes(session.user!.id),
    )
    const target = mine.find((item) => !item.aggregated)!
    expect(
      await screen.findByRole('columnheader', { name: '予定完了日' }),
    ).toBeVisible()
    expect(screen.getAllByRole('row')).toHaveLength(mine.length + 1)
    const filters = screen.getByRole('group', { name: '絞り込み' })
    for (const button of within(filters).getAllByRole('button'))
      expect(button).not.toHaveClass(tabClassName)
    await userEvent.click(within(filters).getByRole('button', { name: '遅れ' }))
    expect(
      within(filters).getByRole('button', { name: '遅れ' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(filters).getByRole('button', { name: '未完了すべて' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getAllByText('遅れ').length).toBeGreaterThan(1)
    await userEvent.click(screen.getByRole('button', { name: target.names.ja }))
    const input = await screen.findByLabelText('進捗率（%）')
    await userEvent.clear(input)
    await userEvent.type(input, '88')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(async () =>
      expect((await api.get('processes', target.id)).progress).toBe(88),
    )
  })
  it('shows unset aggregated progress as a dash and formats progress', async () => {
    const api = setup()
    const session = await api.getSession()
    const mine = (await api.list('processes', { limit: 10000 })).items.filter(
      (item) =>
        item.projectId === 'project-1' &&
        item.status !== 'completed' &&
        item.assigneeIds.includes(session.user!.id),
    )
    const parent = mine.find((item) => item.progressUnset)!
    expect(parent).toBeDefined()
    const row = (
      await screen.findByRole('button', { name: parent.names.ja })
    ).closest('tr')!
    expect(within(row).getByText('—')).toBeVisible()
    expect(within(row).queryByText(`${parent.progress}%`)).toBeNull()
  })
  it('opens aggregated parents read-only without progress errors', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1'] },
    })
    const session = await api.getSession()
    const all = (await api.list('processes', { limit: 10000 })).items
    const parent = all.find(
      (item) =>
        item.projectId === 'project-1' &&
        item.status !== 'completed' &&
        item.progressUnset &&
        item.assigneeIds.includes(session.user!.id),
    )!
    const children = all.filter((item) => item.parentId === parent.id)
    for (const [index, child] of children.entries())
      await api.update('processes', child.id, {
        version: child.version,
        effort: index ? 2 : 1,
        progress: index ? 0 : 100,
      })
    const rolled = await api.get('processes', parent.id)
    expect(rolled.progressUnset).toBeUndefined()
    expect(Number.isInteger(rolled.progress)).toBe(false)
    setup(api)
    await userEvent.click(
      await screen.findByRole('button', { name: parent.names.ja }),
    )
    const input = await screen.findByLabelText('進捗率（%）')
    expect(input).toBeDisabled()
    expect(input).toHaveValue(rolled.progress)
    expect(screen.queryByText('0〜100 の整数で入力してください')).toBeNull()
  })
  async function openFirstProcess() {
    const api = setup()
    const session = await api.getSession()
    const target = (await api.list('processes', { limit: 10000 })).items
      .filter(
        (item) =>
          item.projectId === 'project-1' &&
          item.status !== 'completed' &&
          item.assigneeIds.includes(session.user!.id),
      )
      .sort((a, b) => a.endDate.localeCompare(b.endDate))[0]
    await userEvent.click(
      await screen.findByRole('button', { name: target.names.ja }),
    )
    const input = await screen.findByLabelText('進捗率（%）')
    await userEvent.clear(input)
    await userEvent.type(input, '55')
    return { api, target, input }
  }
  it('cancels completion without writing and can save progress alone', async () => {
    const { api, input, target } = await openFirstProcess()
    await userEvent.clear(input)
    await userEvent.type(input, '100')
    expect(await screen.findByText(/状態は「進行中」になります/)).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: '完了登録へ進む' }),
    )
    await userEvent.click(await screen.findByRole('button', { name: '取消' }))
    expect(input).toHaveValue(100)
    expect((await api.get('processes', target.id)).version).toBe(target.version)
    await userEvent.click(screen.getByRole('button', { name: '進捗のみ保存' }))
    await waitFor(async () =>
      expect(await api.get('processes', target.id)).toMatchObject({
        status: 'in-progress',
        progress: 100,
        actualStartDate: target.actualStartDate,
        actualEndDate: target.actualEndDate,
      }),
    )
  })
  it('confirms status and actual dates before completing the same process', async () => {
    const api = setup()
    const target = await api.get('processes', 'process-1-3')
    const open = await screen.findByRole('button', { name: target.names.ja })
    await userEvent.click(open)
    const progress = await screen.findByLabelText('進捗率（%）')
    await userEvent.clear(progress)
    await userEvent.type(progress, '100')
    await userEvent.click(
      screen.getByRole('button', { name: '完了登録へ進む' }),
    )
    const editor = within(
      await screen.findByRole('dialog', { name: '工程の編集' }),
    )
    expect(
      await editor.findByRole('button', { name: /完了 状態/ }),
    ).toBeEnabled()
    expect(editor.getByLabelText('進捗（%）')).toHaveValue(100)
    await userEvent.type(editor.getByLabelText('実績開始日'), target.startDate)
    await userEvent.type(editor.getByLabelText(/実績終了日/), target.endDate)
    await userEvent.click(editor.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(open).not.toBeInTheDocument())
    expect(await api.get('processes', target.id)).toMatchObject({
      status: 'completed',
      progress: 100,
      actualStartDate: target.startDate,
      actualEndDate: target.endDate,
    })
  })
  it('confirms before discarding unsaved progress from footer actions', async () => {
    await openFirstProcess()
    const closers = screen.getAllByRole('button', { name: '閉じる' })
    await userEvent.click(closers[closers.length - 1])
    expect(await screen.findByText('変更を破棄しますか？')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '編集を続ける' }))
    expect(screen.getByLabelText('進捗率（%）')).toHaveValue(55)
    await userEvent.click(
      screen.getByRole('button', { name: '工程の詳細を開く' }),
    )
    await userEvent.click(await screen.findByRole('button', { name: '破棄' }))
    expect(
      await screen.findByText(/\/projects\/project-1\/processes\//),
    ).toBeVisible()
  })
  it('keeps the base version captured when editing started', async () => {
    const { api, target } = await openFirstProcess()
    await api.update('processes', target.id, {
      version: target.version,
      progress: 10,
    })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('保存できません')
    expect((await api.get('processes', target.id)).progress).toBe(10)
  })
  it('queries only my processes server-side, following every page', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1'] },
    })
    const list = vi.spyOn(api, 'list')
    setup(api)
    await screen.findByRole('columnheader', { name: '予定完了日' })
    const session = await api.getSession()
    const calls = list.mock.calls.filter(
      ([resource]) => resource === 'processes',
    )
    expect(calls.length).toBeGreaterThan(0)
    for (const [, filters] of calls)
      expect(filters).toMatchObject({ assigneeId: session.user!.id })
  })
  it('keeps other tabs usable and retries when only the process request fails', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1'] },
    })
    const list = api.list.bind(api)
    let broken = true
    vi.spyOn(api, 'list').mockImplementation(((
      resource: never,
      ...rest: never[]
    ) =>
      broken && (resource as string) === 'processes'
        ? Promise.reject(new Error('boom'))
        : (list as (...a: unknown[]) => unknown)(resource, ...rest)) as never)
    setup(api)
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    await userEvent.click(screen.getByRole('tab', { name: '担当案件' }))
    const project = await api.get('projects', 'project-1')
    expect(
      await screen.findByRole('button', { name: project.names.ja }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('tab', { name: '担当工程' }))
    broken = false
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(
      await screen.findByRole('columnheader', { name: '予定完了日' }),
    ).toBeVisible()
  })
  it('falls back to project metadata permissions when process permissions are omitted', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1'] },
    })
    const list = api.list.bind(api)
    vi.spyOn(api, 'list').mockImplementation((async (
      resource: never,
      ...rest: never[]
    ) => {
      const page = await (
        list as (...a: unknown[]) => Promise<{ items: object[] }>
      )(resource, ...rest)
      return (resource as string) === 'processes'
        ? {
            ...page,
            items: page.items.map((item) => ({
              ...item,
              permissions: undefined,
            })),
          }
        : page
    }) as never)
    vi.spyOn(api, 'getProcessMetadata').mockResolvedValue({
      canEdit: false,
      editableFields: [],
    } as never)
    setup(api)
    const rows = await screen.findAllByRole('row')
    await userEvent.click(within(rows[1]).getByRole('button'))
    const save = await screen.findByRole('button', { name: '保存' })
    await waitFor(() => expect(save).toBeDisabled())
    expect(screen.getByLabelText('進捗率（%）')).toBeDisabled()
  })
})
