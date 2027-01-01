import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, type Project } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import ProjectsPage from './ProjectsPage'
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
    </p>
  )
}
function setup(
  entry = '/projects',
  api = createStubApi({
    databaseName: crypto.randomUUID(),
    scenario: { projectIds: ['project-1', 'project-2'] },
  }),
) {
  clients.push(api)
  const list = vi.spyOn(api, 'list')
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const page = () => (
    <QueryClientProvider client={query}>
      <ApiProvider api={api}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="*" element={<Destination />} />
          </Routes>
        </MemoryRouter>
      </ApiProvider>
    </QueryClientProvider>
  )
  const view = render(page())
  // Opens the list again with the same app state, as after leaving and returning.
  const reopen = () => {
    view.unmount()
    render(page())
  }
  return { api, list, query, unmount: view.unmount, reopen }
}
describe('project list controls', () => {
  it('orders flagged projects by delay and opens counts with the same project and condition', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const page = await api.list('projects')
    const items = page.items.slice(0, 3).map((project, index): Project => ({
      ...project,
      risk: {
        delayedCount: [1, 2, 0][index],
        maxDelayDays: [2, 10, 0][index],
        openAlertCount: index === 2 ? 0 : 3,
        atRisk: index !== 2,
        nextMilestone: {
          source: index === 1 ? 'wbs' : 'processes',
          id: 'milestone',
          names: { ja: '納入', en: 'Delivery' },
          date: '2027-01-03',
        },
      },
    }))
    vi.spyOn(api, 'list').mockResolvedValue({ ...page, items })
    setup('/projects', api)
    const sort = await screen.findByRole('button', { name: 'リスク' })
    await userEvent.click(sort)
    await userEvent.click(sort)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent(items[1].names.ja)
    expect(rows[0]).toHaveTextContent('要確認')
    expect(rows[0]).toHaveTextContent('10 日')
    expect(rows[0]).toHaveTextContent('2027-01-03 納入')
    expect(rows[2]).not.toHaveTextContent('要確認')
    await act(() => i18n.changeLanguage('en'))
    expect(rows[0]).toHaveTextContent('2027-01-03 Delivery')
    expect(
      screen.getAllByRole('link', { name: /Delivery/ })[0],
    ).toHaveAttribute('href', `/projects/${items[1].id}/wbs?selected=milestone`)
    expect(
      screen.getAllByRole('link', { name: /Delivery/ })[1],
    ).toHaveAttribute('href', `/projects/${items[0].id}/processes/milestone`)
    expect(
      screen.queryByRole('link', { name: /Show 0 / }),
    ).not.toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('At risk')
    const delayed = screen.getByRole('link', { name: /2 delayed processes/ })
    const destination = new URL(
      delayed.getAttribute('href')!,
      'https://test.invalid',
    )
    expect(destination.pathname).toBe(`/projects/${items[1].id}/processes`)
    expect(destination.searchParams.get('mode')).toBe('list')
    expect(JSON.parse(destination.searchParams.get('conditions')!)).toEqual([
      { field: 'isDelayed', operator: 'eq', value: true },
    ])
    await userEvent.click(
      screen.getAllByRole('link', { name: /3 open alerts/ })[0],
    )
    expect(
      await screen.findByText(`/alerts?projectId=${items[1].id}&status=open`),
    ).toBeVisible()
  })
  it('uses the owner ID and completion default while preserving explicit status and navigation', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const page = await api.list('projects')
    const [mine, other, completed] = page.items
    vi.spyOn(api, 'list').mockResolvedValue({
      ...page,
      items: [
        mine,
        { ...other, ownerId: 'other' },
        { ...completed, status: 'completed' },
      ],
    })
    const metadata = await api.getProjectMetadata()
    vi.spyOn(api, 'getProjectMetadata').mockResolvedValue({
      ...metadata,
      assignees: [
        ...metadata.assignees,
        { id: 'other', name: 'Yuki', names: { ja: 'ゆき', en: 'Yuki' } },
      ],
    })
    setup('/projects?target=wbs&owner=me&status=all', api)
    expect(
      await screen.findByRole('link', { name: completed.names.ja }),
    ).toBeVisible()
    expect(screen.queryByText(other.names.ja)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(
      screen.getByRole('checkbox', { name: '自分が責任者' }),
    ).not.toBeChecked()
    expect(screen.getByRole('link', { name: other.names.ja })).toHaveAttribute(
      'href',
      `/projects/${other.id}/wbs`,
    )
    expect(screen.getByText('ゆき')).toBeVisible()
    expect(screen.queryByText(completed.names.ja)).not.toBeInTheDocument()
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '状態' }),
      'completed',
    )
    expect(screen.getByText(completed.names.ja)).toBeVisible()
    expect(screen.queryByText(mine.names.ja)).not.toBeInTheDocument()
  })
  it('shows completed projects on first load when configured', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const metadata = await api.getProjectMetadata()
    vi.spyOn(api, 'getProjectMetadata').mockResolvedValue({
      ...metadata,
      showCompletedProjects: true,
    })
    const page = await api.list('projects')
    const completed = { ...page.items[0], status: 'completed' as const }
    vi.spyOn(api, 'list').mockResolvedValue({ ...page, items: [completed] })
    setup('/projects', api)
    expect(
      await screen.findByRole('link', { name: completed.names.ja }),
    ).toBeVisible()
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: '状態' }),
      'unfinished',
    )
    expect(screen.getByText('該当なし')).toBeVisible()
  })
  it('opens the process-type cross-project view without selecting a project', async () => {
    setup()
    await userEvent.click(
      await screen.findByRole('button', { name: '工程種別で見る' }),
    )
    expect(
      await screen.findByText('/cross-projects/process-types'),
    ).toBeVisible()
  })
  it('uses the saved progress display settings in the project list', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      progressFractionDigits: 2,
      progressRounding: 'truncate',
    })
    const project = await api.get('projects', 'project-1')
    setup('/projects', api)
    const row = (
      await screen.findByRole('link', { name: project.names.ja })
    ).closest('tr')!
    expect(row).toHaveTextContent('—')
    expect(row).not.toHaveTextContent('42.00%')
    const large = await api.get('projects', 'project-4')
    const value = (await api.getProjectSummary(large.id)).metrics.find(
      (m) => m.id === 'progress',
    )!.value!
    const largeRow = (
      await screen.findByRole('link', { name: large.names.ja })
    ).closest('tr')!
    expect(largeRow).toHaveTextContent(
      (Math.trunc(value * 100) / 100).toFixed(2) + '%',
    )
    expect((await api.get('projects', project.id)).progress).toBe(42)
  })
  it('uses the navigation title without duplicating the my-work destination', async () => {
    setup()
    expect(
      await screen.findByRole('heading', { name: '案件一覧' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('link', { name: '自分の作業' }),
    ).not.toBeInTheDocument()
  })
  it('explains empty selection and opens the normal Gantt for one selected project', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    const gantt = screen.getByRole('button', { name: '選択案件のガント' })
    expect(gantt).toHaveAccessibleDescription('案件を選択してください。')
    await userEvent.click(
      screen.getByRole('checkbox', { name: `${project.names.ja}を選択` }),
    )
    expect(gantt).toBeEnabled()
    await userEvent.click(gantt)
    expect(await screen.findByText('/projects/project-1/gantt')).toBeVisible()
  })
  it('explains which screen will open when a navigation target is pending', async () => {
    setup('/projects?target=wbs')
    expect(
      await screen.findByText('開く案件を選択してください（WBS）'),
    ).toBeVisible()
  })
  it('creates and reloads a project using API defaults and multiple related numbers', async () => {
    const { api } = setup()
    api.setScenario({})
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    await userEvent.click(
      await screen.findByRole('button', { name: '案件を追加' }),
    )
    const name = await screen.findByRole('textbox', { name: '案件名' })
    expect(screen.getByLabelText('案件 ID')).toHaveAttribute('readonly')
    await userEvent.type(name, '新しい計画')
    await userEvent.type(
      screen.getByRole('textbox', { name: '案件番号' }),
      'NEW-001',
    )
    fireEvent.change(
      screen.getByLabelText(/^開始日/, {
        selector: 'input, select, textarea',
      }),
      {
        target: { value: project.startDate },
      },
    )
    fireEvent.change(
      screen.getByLabelText(/^完了日/, { selector: 'input, select, textarea' }),
      {
        target: { value: project.endDate },
      },
    )
    await userEvent.type(screen.getByLabelText('関連受注番号'), '0007\n0008')
    await userEvent.type(screen.getByLabelText('関連生産番号'), '0009\n0010')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    const created = (await api.list('projects')).items.find(
      (item) => item.code === 'NEW-001',
    )!
    expect(await api.get('projects', created.id)).toMatchObject({
      name: '新しい計画',
      progress: 0,
      status: (await api.getProjectMetadata()).defaults.status,
      orderNumbers: ['0007', '0008'],
      productionNumbers: ['0009', '0010'],
    })
    expect(
      await screen.findByRole('link', { name: '新しい計画' }),
    ).toHaveAttribute('href', `/projects/${created.id}`)
  })
  it('retains a rejected project edit, confirms dirty dismissal, and retries without losing inputs', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    await userEvent.click(
      await screen.findByRole('button', {
        name: `${project.names.ja}の基本情報を編集`,
      }),
    )
    const name = await screen.findByRole('textbox', { name: '案件名' })
    await userEvent.clear(name)
    await userEvent.type(name, '保持する案件名')
    api.setScenario({ failure: 'validation' })
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(
      await screen.findByRole('heading', { name: '保存できませんでした' }),
    ).toBeVisible()
    expect(name).toHaveValue('保持する案件名')
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    await userEvent.click(screen.getByRole('button', { name: '編集を続ける' }))
    expect(name).toHaveValue('保持する案件名')
    api.setScenario({})
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect((await api.get('projects', project.id)).name).toBe('保持する案件名')
  })
  it('disables basic-information writes when API metadata denies them', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    vi.spyOn(api, 'getProjectMetadata').mockImplementation(async () => ({
      fields: [],
      statuses: [],
      assignees: [],
      calendars: [],
      defaults: {},
      canCreate: false,
      canEdit: false,
    }))
    setup('/projects', api)
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    expect(screen.getByRole('button', { name: '案件を追加' })).toBeDisabled()
    expect(
      screen.getByRole('button', {
        name: `${project.names.ja}の基本情報を編集`,
      }),
    ).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: '案件を追加' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('edits documented project basics and preserves related order and production numbers', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    await userEvent.click(
      await screen.findByRole('button', {
        name: `${project.names.ja}の基本情報を編集`,
      }),
    )
    await screen.findByRole('dialog', { name: '基本情報を編集' })
    expect(await screen.findByRole('textbox', { name: '案件 ID' })).toHaveValue(
      project.id,
    )
    expect(screen.getByLabelText('案件 ID')).toHaveAttribute('readonly')
    await userEvent.clear(screen.getByRole('textbox', { name: '案件名' }))
    await userEvent.type(
      screen.getByRole('textbox', { name: '案件名' }),
      '入力した案件名',
    )
    await userEvent.clear(screen.getByLabelText('概要'))
    await userEvent.type(screen.getByLabelText('概要'), '更新した概要')
    const department = screen.getByRole('textbox', { name: '担当部門' })
    await userEvent.clear(department)
    await userEvent.type(department, '計画部門')
    await userEvent.clear(screen.getByLabelText('関連受注番号'))
    await userEvent.type(screen.getByLabelText('関連受注番号'), '0001\n0002')
    await userEvent.clear(screen.getByLabelText('関連生産番号'))
    await userEvent.type(screen.getByLabelText('関連生産番号'), '0010\n0011')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(await api.get('projects', project.id)).toMatchObject({
      name: '入力した案件名',
      description: '更新した概要',
      department: '計画部門',
      orderNumbers: ['0001', '0002'],
      productionNumbers: ['0010', '0011'],
    })
    expect(
      await screen.findByRole('link', { name: '入力した案件名' }),
    ).toBeVisible()
  })
  it.each(['wbs', 'processes', 'capacity'] as const)(
    'honors a whitelisted %s destination when choosing a project',
    async (target) => {
      const { api } = setup(`/projects?target=${target}`)
      const project = await api.get('projects', 'project-1')
      const link = await screen.findByRole('link', { name: project.names.ja })
      const destination =
        target === 'capacity'
          ? `/capacity?projectId=${project.id}`
          : `/projects/${project.id}/${target}`
      expect(link).toHaveAttribute('href', destination)
      await userEvent.click(link)
      expect(await screen.findByText(destination)).toBeVisible()
    },
  )
  it('does not use an untrusted project navigation destination', async () => {
    const { api } = setup('/projects?target=https://outside.invalid')
    const project = await api.get('projects', 'project-1')
    expect(
      await screen.findByRole('link', { name: project.names.ja }),
    ).toHaveAttribute('href', `/projects/${project.id}`)
  })
  it('exposes a real project link and named selection while recording views on activation', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    const create = vi.spyOn(api, 'create')
    const link = await screen.findByRole('link', { name: project.names.ja })
    expect(link).toHaveAttribute('href', `/projects/${project.id}`)
    expect(
      screen.getByRole('checkbox', { name: `${project.names.ja}を選択` }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: project.names.ja }),
    ).not.toBeInTheDocument()
    link.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('/projects/project-1')).toBeVisible()
    expect(create).toHaveBeenCalledWith(
      'activities',
      expect.objectContaining({
        projectId: project.id,
        entityId: project.id,
        resource: 'projects',
        kind: 'viewed',
        title: project.names.ja,
      }),
    )
  })
  it('preserves native modified-click behavior and localized labels without changing selection identity', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    const create = vi.spyOn(api, 'create')
    await screen.findByRole('link', { name: project.names.ja })
    await userEvent.click(
      screen.getByRole('checkbox', { name: `${project.names.ja}を選択` }),
    )
    await act(() => i18n.changeLanguage('en'))
    expect(
      screen.getByRole('checkbox', { name: `Select ${project.names.en}` }),
    ).toBeChecked()
    const link = screen.getByRole('link', { name: project.names.en })
    expect(link).toHaveAttribute('href', `/projects/${project.id}`)
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true)
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        'activities',
        expect.objectContaining({ entityId: project.id, kind: 'viewed' }),
      ),
    )
    expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible()
    expect(screen.queryByText('/projects/project-1')).not.toBeInTheDocument()
  })
  it('retries a rejected column save using the retained preference update', async () => {
    const { api } = setup()
    const save = vi.spyOn(api, 'savePreferences')
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    await waitFor(() =>
      expect(
        screen.getByRole('menuitemcheckbox', { name: '顧客' }),
      ).not.toHaveAttribute('aria-disabled'),
    )
    api.setScenario({ failure: 'validation' })
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: '顧客' }),
    )
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    api.setScenario({})
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: '顧客' }),
      ).not.toBeInTheDocument(),
    )
  })
  it('filters as you type, retains selection across filtering and opens authorized cross-project ids', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    const second = await api.get('projects', 'project-2')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(
      screen.getByRole('checkbox', { name: `${project.names.ja}を選択` }),
    )
    await userEvent.click(
      screen.getByRole('checkbox', { name: `${second.names.ja}を選択` }),
    )
    await userEvent.type(
      screen.getByLabelText('案件名・案件番号'),
      project.code,
    )
    expect(
      screen.queryByRole('checkbox', { name: `${second.names.ja}を選択` }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('2件選択')).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: '選択案件のガント' }),
    )
    expect(
      await screen.findByText(
        '/cross-projects/gantt?projects=project-1,project-2',
      ),
    ).toBeVisible()
  })
  it('does not open a project after authorization is revoked', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('link', { name: project.names.ja })
    api.setScenario({ projectIds: ['project-2'] })
    await userEvent.click(screen.getByRole('link', { name: project.names.ja }))
    expect(
      await screen.findByRole('heading', { name: 'この案件を開けません' }),
    ).toBeVisible()
    expect(screen.queryByText('/projects/project-1')).not.toBeInTheDocument()
  })
  it('clears the saved columns when reset so later attribute columns appear', async () => {
    const api = createStubApi({
      databaseName: crypto.randomUUID(),
      scenario: { projectIds: ['project-1', 'project-2'] },
    })
    const preferences = await api.getPreferences()
    await api.savePreferences({
      ...preferences,
      columns: { ...preferences.columns, projects: ['status'] },
    })
    setup('/projects', api)
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    expect(
      screen.queryByRole('columnheader', { name: '顧客' }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const reset = screen.getByRole('menuitem', { name: '初期の表示に戻す' })
    await waitFor(() => expect(reset).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(reset)
    expect(
      await screen.findByRole('columnheader', { name: '顧客' }),
    ).toBeVisible()
    await waitFor(async () =>
      expect((await api.getPreferences()).columns).not.toHaveProperty(
        'projects',
      ),
    )
  })
  it('applies column choices made during a save and saves them afterwards', async () => {
    const { api } = setup()
    const save = api.savePreferences.bind(api)
    let release = () => {}
    const spy = vi
      .spyOn(api, 'savePreferences')
      .mockImplementation(async (input) => {
        await new Promise<void>((resolve) => (release = resolve))
        return save(input)
      })
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const customer = screen.getByRole('menuitemcheckbox', { name: '顧客' })
    await waitFor(() => expect(customer).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(customer)
    expect(await screen.findByText('保存しています…')).toHaveAttribute(
      'role',
      'status',
    )
    expect(screen.getByRole('menu')).not.toHaveAttribute('aria-busy')
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: '状態' }),
    )
    for (const name of ['顧客', '状態'])
      expect(
        screen.queryByRole('columnheader', { name }),
      ).not.toBeInTheDocument()
    expect(spy).toHaveBeenCalledOnce()
    release()
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    release()
    await waitFor(async () => {
      const columns = (await api.getPreferences()).columns.projects
      expect(columns).not.toContain('customer')
      expect(columns).not.toContain('status')
    })
    expect(
      screen.queryByRole('columnheader', { name: '状態' }),
    ).not.toBeInTheDocument()
  })
  it('saves a column choice waiting for an earlier save after the list closes', async () => {
    const { api, unmount } = setup()
    const save = api.savePreferences.bind(api)
    let release = () => {}
    const spy = vi
      .spyOn(api, 'savePreferences')
      .mockImplementation(async (input) => {
        await new Promise<void>((resolve) => (release = resolve))
        return save(input)
      })
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const customer = screen.getByRole('menuitemcheckbox', { name: '顧客' })
    await waitFor(() => expect(customer).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(customer)
    await waitFor(() => expect(spy).toHaveBeenCalledOnce())
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: '状態' }),
    )
    unmount()
    release()
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2))
    release()
    await waitFor(async () => {
      const columns = (await api.getPreferences()).columns.projects
      expect(columns).not.toContain('customer')
      expect(columns).not.toContain('status')
    })
  })
  it('goes back to the saved columns when a save fails and retries the choice with the latest version', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const customer = screen.getByRole('menuitemcheckbox', { name: '顧客' })
    await waitFor(() => expect(customer).not.toHaveAttribute('aria-disabled'))
    // Another tab saves first, so the version on this screen is out of date.
    const other = await api.getPreferences()
    await api.savePreferences({ ...other, density: 'compact' })
    vi.spyOn(api, 'savePreferences').mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(customer)
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    expect(screen.getByRole('columnheader', { name: '顧客' })).toBeVisible()
    expect(customer).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: '顧客' }),
      ).not.toBeInTheDocument(),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', {
          name: 'データを取得できませんでした',
        }),
      ).not.toBeInTheDocument(),
    )
    const saved = await api.getPreferences()
    expect(saved.columns.projects).not.toContain('customer')
    expect(saved.density).toBe('compact')
  })
  it('drops a failed choice once a newer choice is saved', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    const save = api.savePreferences.bind(api)
    let fail!: () => void
    vi.spyOn(api, 'savePreferences')
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = () => reject(new Error('offline'))
          }),
      )
      .mockImplementation(save)
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const customer = screen.getByRole('menuitemcheckbox', { name: '顧客' })
    await waitFor(() => expect(customer).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(customer)
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: '状態' }),
    )
    fail()
    await waitFor(() => expect(api.savePreferences).toHaveBeenCalledTimes(2))
    await waitFor(async () =>
      expect((await api.getPreferences()).columns.projects).toBeDefined(),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: '状態' }),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: 'データを取得できませんでした' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: '顧客' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: '再試行' }),
    ).not.toBeInTheDocument()
    const saved = (await api.getPreferences()).columns.projects
    expect(saved).not.toContain('customer')
    expect(saved).not.toContain('status')
    expect(api.savePreferences).toHaveBeenCalledTimes(2)
  })
  it('retries a failed column choice after leaving and returning to the list', async () => {
    const { api, reopen } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    const customer = screen.getByRole('menuitemcheckbox', { name: '顧客' })
    await waitFor(() => expect(customer).not.toHaveAttribute('aria-disabled'))
    const other = await api.getPreferences()
    await api.savePreferences({ ...other, density: 'compact' })
    vi.spyOn(api, 'savePreferences').mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(customer)
    await screen.findByRole('heading', { name: 'データを取得できませんでした' })
    reopen()
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    expect(
      screen.getByRole('heading', { name: 'データを取得できませんでした' }),
    ).toBeVisible()
    expect(screen.getByRole('columnheader', { name: '顧客' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '再試行' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: '顧客' }),
      ).not.toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('heading', { name: 'データを取得できませんでした' }),
    ).not.toBeInTheDocument()
    const saved = await api.getPreferences()
    expect(saved.columns.projects).not.toContain('customer')
    expect(saved.density).toBe('compact')
  })
  it('persists direct column choices and shows a filtered empty state', async () => {
    const { api } = setup()
    const project = await api.get('projects', 'project-1')
    await screen.findByRole('checkbox', { name: `${project.names.ja}を選択` })
    await userEvent.click(screen.getByRole('button', { name: '表示列' }))
    await waitFor(() =>
      expect(
        screen.getByRole('menuitemcheckbox', { name: '顧客' }),
      ).not.toHaveAttribute('aria-disabled'),
    )
    await userEvent.click(
      screen.getByRole('menuitemcheckbox', { name: '顧客' }),
    )
    await waitFor(() =>
      expect(
        screen.queryByRole('columnheader', { name: '顧客' }),
      ).not.toBeInTheDocument(),
    )
    expect((await api.getPreferences()).columns.projects).not.toContain(
      'customer',
    )
    expect(screen.getByRole('columnheader', { name: /案件番号/ })).toBeVisible()
    await userEvent.type(screen.getByLabelText('案件名・案件番号'), 'no-match')
    expect(
      await screen.findByRole('heading', { name: '該当なし' }),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(
      await screen.findByRole('checkbox', {
        name: `${project.names.ja}を選択`,
      }),
    ).toBeVisible()
  })
  it('restores search, status and the destination from a project list URL', async () => {
    const { api } = setup('/projects?q=PJ-2026-001&status=active&target=wbs')
    const first = await api.get('projects', 'project-1')
    const second = await api.get('projects', 'project-2')
    const link = await screen.findByRole('link', { name: first.names.ja })
    expect(link).toHaveAttribute('href', '/projects/project-1/wbs')
    expect(screen.getByRole('searchbox')).toHaveValue(first.code)
    expect(screen.getByLabelText('状態', { selector: 'select' })).toHaveValue(
      'active',
    )
    expect(
      screen.queryByRole('link', { name: second.names.ja }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(
      await screen.findByRole('link', { name: second.names.ja }),
    ).toHaveAttribute('href', '/projects/project-2/wbs')
  })
  it('shows and filters published project attributes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    const metadata = await api.getProjectMetadata()
    vi.spyOn(api, 'getProjectMetadata').mockResolvedValue({
      ...metadata,
      attributes: [
        {
          id: 'machineModel',
          names: { ja: '機種', en: 'Model' },
          type: 'select',
          required: false,
          editable: true,
          searchable: true,
          defaultValue: null,
          target: 'project',
          options: [
            { code: 'mx', names: { ja: 'MX 型', en: 'MX' } },
            { code: 'lx', names: { ja: 'LX 型', en: 'LX' } },
          ],
        },
      ],
    })
    const [first, second] = await Promise.all(
      ['project-1', 'project-2'].map((id) => api.get('projects', id)),
    )
    for (const [project, model] of [
      [first, 'mx'],
      [second, 'lx'],
    ] as const)
      await api.update('projects', project.id, {
        version: project.version,
        attributes: { ...project.attributes, machineModel: model },
      })
    setup('/projects', api)
    await screen.findByRole('link', { name: first.names.ja })
    expect(
      await screen.findByRole('columnheader', { name: /機種/ }),
    ).toBeVisible()
    expect(screen.getByRole('cell', { name: 'MX 型' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
    await userEvent.selectOptions(
      screen.getByLabelText('機種', {
        selector: 'input, select, textarea',
      }),
      'lx',
    )
    expect(
      screen.queryByRole('link', { name: first.names.ja }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: second.names.ja })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(
      screen.getByLabelText('機種', {
        selector: 'input, select, textarea',
      }),
    ).toHaveValue('')
    expect(
      await screen.findByRole('link', { name: first.names.ja }),
    ).toBeVisible()
  })
})
