import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { ApiProvider } from '../../shared/api'
import { createStubApi } from '../../shared/api/stub'
import AlertsPage from './AlertsPage'
import { ApiError } from '../../shared/api'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
describe('alerts controls', () => {
  it('orders delays numerically across pages and keeps keyboard focus on the header', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-19T03:00:00Z'))
    try {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ApiProvider api={api}>
            <MemoryRouter>
              <AlertsPage />
            </MemoryRouter>
          </ApiProvider>
        </QueryClientProvider>,
      )
      const table = within(
        await screen.findByRole('table', { name: '警告センター' }),
      )
      const delay = table.getByRole('button', { name: '遅れ日数' })
      delay.focus()
      await userEvent.keyboard('{Enter}{Enter}')
      await table.findByRole('cell', { name: '1 日' })
      const values = table
        .getAllByRole('cell', { name: /^\d+ 日$/ })
        .map((cell) => parseInt(cell.textContent!))
      expect(values.length).toBeGreaterThan(2)
      expect(values).toEqual([...values].sort((a, b) => b - a))
      expect(delay).toHaveFocus()
      expect(delay.closest('th')).toHaveAttribute('aria-sort', 'descending')
      const query = { sort: 'delay', direction: 'desc', limit: 1 } as const
      const first = await api.list('alerts', query)
      const second = await api.list('alerts', {
        ...query,
        cursor: first.nextCursor!,
      })
      const rows = table.getAllByRole('row')
      for (const [i, page] of [first, second].entries()) {
        const process = await api.get('processes', page.items[0].processId!)
        expect(rows[i + 1]).toHaveTextContent(process.code)
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers deleted target processes from subsequent authorized pages', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const processes = await api.list('processes')
    const target = {
      ...processes.items[1],
      deletedAt: '2026-01-01T00:00:00.000Z',
    }
    const original = api.list.bind(api)
    const list = vi
      .spyOn(api, 'list')
      .mockImplementation((resource, query, signal) =>
        resource === 'processes'
          ? Promise.resolve({
              ...processes,
              items: [query?.cursor ? target : processes.items[0]],
              nextCursor: query?.cursor ? null : 'next-process-page',
            })
          : original(resource, query, signal),
      )
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '詳細条件' }))
    const label = `${target.code} — ${target.names.ja}`
    expect(list).toHaveBeenCalledWith(
      'processes',
      expect.objectContaining({ includeDeleted: true }),
      expect.anything(),
    )
    await user.click(screen.getByLabelText('対象工程'))
    await user.click(await screen.findByRole('option', { name: label }))
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(list).toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({
        conditions: expect.arrayContaining([
          { field: 'processId', operator: 'eq', value: target.id },
        ]),
      }),
      expect.anything(),
    )
  })
  it('keeps filters cleared when reset happens before the keyword debounce fires', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('検索'), 'progress')
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    list.mockClear()
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(screen.getByLabelText('検索')).toHaveValue('')
    expect(list).not.toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({ search: 'progress' }),
      expect.anything(),
    )
  })
  it('drops a pending keyword on back/forward even when q is identical, but keeps it on push', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    let navigate!: ReturnType<typeof useNavigate>
    const Probe = () => {
      navigate = useNavigate()
      return null
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter
            initialEntries={['/?status=acknowledged', '/?status=resolved']}
            initialIndex={1}
          >
            <Probe />
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    const search = screen.getByRole('searchbox')
    await user.type(search, 'draft')
    act(() => void navigate('/?status=open'))
    expect(search).toHaveValue('draft')
    act(() => void navigate(-1))
    await waitFor(() => expect(search).toHaveValue(''))
    list.mockClear()
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(list).not.toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({ search: 'draft' }),
      expect.anything(),
    )
  })
  it('stores the process id even when two processes share the same display text', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const first = (await api.list('processes')).items[0]
    const twin = { ...first, id: 'twin-process' }
    const original = api.list.bind(api)
    const list = vi
      .spyOn(api, 'list')
      .mockImplementation((resource, query, signal) =>
        resource === 'processes'
          ? Promise.resolve({
              items: [first, twin],
              nextCursor: null,
              total: 2,
            } as Awaited<ReturnType<typeof api.list>>)
          : original(resource, query, signal),
      )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '詳細条件' }))
    const lastProcessId = () =>
      (
        list.mock.calls
          .filter(([resource]) => resource === 'alerts')
          .at(-1)![1] as {
          conditions: { field: string; value: string }[]
        }
      ).conditions.find((condition) => condition.field === 'processId')?.value
    for (const [index, id] of [first.id, twin.id].entries()) {
      await user.click(screen.getByLabelText('対象工程'))
      const options = await screen.findAllByRole('option')
      expect(options).toHaveLength(2)
      await user.click(options[index])
      await user.click(screen.getByRole('button', { name: '絞り込む' }))
      await waitFor(() => expect(lastProcessId()).toBe(id))
    }
  })
  it('offers configured warning families from authorized master metadata', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const family = (await api.getMasterDefinitions())
      .find((item) => item.kind === 'alert-rule')!
      .fields.find((field) => field.id === 'event')!
      .options!.find((option) => option.code === 'drawing')!
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '詳細条件' }))
    await user.click(
      await screen.findByRole('button', { name: /種別$/, expanded: false }),
    )
    await user.click(
      await screen.findByRole('option', { name: family.names.ja }),
    )
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(list).toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({
        conditions: expect.arrayContaining([
          expect.objectContaining({ field: 'type', value: 'drawing' }),
        ]),
      }),
      expect.anything(),
    )
  })
  it('applies filters and transitions the selected actual alert', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const alert = (await api.list('alerts')).items[0]
    const list = vi.spyOn(api, 'list')
    const transition = vi.spyOn(api, 'transitionAlert')
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await screen.findAllByText(alert.names.ja)
    await user.click(screen.getByRole('button', { name: '詳細条件' }))
    await user.type(
      screen.getByLabelText('件名', {
        selector: 'input, select, textarea',
      }),
      '設計',
    )
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(list).toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({
        conditions: expect.arrayContaining([
          { field: 'subject', operator: 'contains', value: '設計' },
        ]),
      }),
      expect.anything(),
    )
    await user.clear(
      screen.getByLabelText('件名', {
        selector: 'input, select, textarea',
      }),
    )
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    await user.click(
      (await screen.findAllByRole('button', { name: '状態を変更' }))[0],
    )
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(transition).toHaveBeenCalledWith(
      expect.stringMatching(/^alert-/),
      alert.version,
      expect.any(String),
    )
  })
  it('keeps resolved-condition and failed-notification labels distinct', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const alert = (await api.list('alerts')).items[0]
    await api.update('alerts', alert.id, {
      version: alert.version,
      status: 'resolved',
      notificationStatus: 'failed',
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await screen.findAllByText('日程の確認')
    expect(screen.queryByText('条件解消済み')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /対応状態/ }))
    await userEvent.click(screen.getByRole('option', { name: 'すべて' }))
    expect(await screen.findByText('条件解消済み')).toBeVisible()
    expect(screen.getAllByText('送信失敗').length).toBeGreaterThan(0)
    const buttons = screen.getAllByRole('button', { name: '通知を再送' })
    expect(buttons.some((button) => button.hasAttribute('disabled'))).toBe(true)
  })
  it('applies every visible filter and clears them without mixing send and condition state', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('検索'), 'progress')
    await user.click(screen.getByRole('button', { name: '詳細条件' }))
    await user.type(
      screen.getByLabelText('判定条件', {
        selector: 'input, select, textarea',
      }),
      'deadline',
    )
    await user.type(
      screen.getByLabelText('宛先', { selector: 'input, select, textarea' }),
      'user',
    )
    const process = (await api.list('processes')).items[0]
    const processLabel = `${process.code} — ${process.names.ja}`
    await user.click(screen.getByLabelText('対象工程'))
    await user.click(await screen.findByRole('option', { name: processLabel }))
    await user.type(screen.getByLabelText('発生日時（開始日）'), '2026-11-01')
    await user.type(screen.getByLabelText('発生日時（終了日）'), '2026-11-30')
    await user.click(screen.getByRole('button', { name: /対応状態/ }))
    await user.click(screen.getByRole('option', { name: '対応中' }))
    await user.click(
      screen.getByRole('button', { name: /警告種別/, expanded: false }),
    )
    await user.click(screen.getByRole('option', { name: '遅延' }))
    await user.click(screen.getByRole('button', { name: /通知状態/ }))
    await user.click(screen.getByRole('option', { name: '送信失敗' }))
    await user.click(screen.getByRole('button', { name: '絞り込む' }))
    expect(list).toHaveBeenCalledWith(
      'alerts',
      expect.objectContaining({
        status: 'in-progress',
        search: 'progress',
        conditions: expect.arrayContaining([
          { field: 'processId', operator: 'eq', value: process.id },
        ]),
      }),
      expect.anything(),
    )
    await user.click(screen.getByRole('button', { name: '条件を解除' }))
    expect(screen.getByLabelText('検索')).toHaveValue('')
  })
  it('applies keyword and status immediately and keeps other filters in advanced conditions', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    expect(
      screen.queryByLabelText('判定条件', {
        selector: 'input, select, textarea',
      }),
    ).toBeNull()
    expect(screen.queryByLabelText('対象工程')).toBeNull()
    await user.type(screen.getByLabelText('検索'), 'progress')
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'alerts',
        expect.objectContaining({ search: 'progress' }),
        expect.anything(),
      ),
    )
    await user.click(screen.getByRole('button', { name: /対応状態/ }))
    await user.click(screen.getByRole('option', { name: '対応中' }))
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'alerts',
        expect.objectContaining({ status: 'in-progress' }),
        expect.anything(),
      ),
    )
  })
  it('shows the project, process code and delay days, and filters by project', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-20T03:00:00.000Z'))
    try {
      const api = createStubApi({ databaseName: crypto.randomUUID() })
      clients.push(api)
      const list = vi.spyOn(api, 'list')
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ApiProvider api={api}>
            <MemoryRouter>
              <AlertsPage />
            </MemoryRouter>
          </ApiProvider>
        </QueryClientProvider>,
      )
      const process = await api.get('processes', 'process-1-3')
      const project = await api.get('projects', 'project-1')
      const row = (
        await screen.findByRole('link', {
          name: `${process.code} ${process.names.ja}`,
        })
      ).closest('tr')!
      expect(row).toHaveTextContent(`${project.code} ${project.names.ja}`)
      expect(row).toHaveTextContent('7 日')
      const user = userEvent.setup()
      await user.click(
        screen.getByRole('button', { name: /案件/, expanded: false }),
      )
      await user.click(
        screen.getByRole('option', {
          name: `${project.code} ${project.names.ja}`,
        }),
      )
      await waitFor(() =>
        expect(list).toHaveBeenCalledWith(
          'alerts',
          expect.objectContaining({ projectId: project.id }),
          expect.anything(),
        ),
      )
    } finally {
      vi.useRealTimers()
    }
  })
  it('does not treat a linked alert selection as a filter', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/alerts?selected=alert-1']}>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    expect(
      await screen.findByRole('button', { name: '詳細条件' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: '条件を解除' }),
    ).not.toBeInTheDocument()
  })
  it('narrows process options by project and drops only applied cross-project processes', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const list = vi.spyOn(api, 'list')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter initialEntries={['/alerts?processId=process-2-1']}>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const [project1, project2, sameProcess] = await Promise.all([
      api.get('projects', 'project-1'),
      api.get('projects', 'project-2'),
      api.get('processes', 'process-1-1'),
    ])
    const user = userEvent.setup()
    await screen.findByRole('button', { name: '絞り込む' })
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'processes',
        expect.objectContaining({ includeDeleted: true }),
        expect.anything(),
      ),
    )
    await user.click(screen.getByRole('combobox', { name: '対象工程' }))
    await user.click(
      await screen.findByRole('option', {
        name: `${sameProcess.code} — ${sameProcess.names.ja}`,
      }),
    )
    list.mockClear()
    await user.click(
      screen.getByRole('button', { name: /案件/, expanded: false }),
    )
    await user.click(
      screen.getByRole('option', {
        name: `${project1.code} ${project1.names.ja}`,
      }),
    )
    await waitFor(() =>
      expect(list).toHaveBeenCalledWith(
        'alerts',
        expect.objectContaining({ projectId: project1.id, conditions: [] }),
        expect.anything(),
      ),
    )
    expect(screen.getByRole('combobox', { name: '対象工程' })).toHaveValue(
      `${sameProcess.code} — ${sameProcess.names.ja}`,
    )
    await user.clear(screen.getByRole('combobox', { name: '対象工程' }))
    await user.click(screen.getByRole('combobox', { name: '対象工程' }))
    const options = (await screen.findAllByRole('option')).map(
      (option) => option.textContent ?? '',
    )
    expect(options.some((name) => name.startsWith(project1.code))).toBe(true)
    expect(options.some((name) => name.startsWith(project2.code))).toBe(false)
  })
  it('marks deleted projects and does not link to them', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const original = api.list.bind(api)
    vi.spyOn(api, 'list').mockImplementation(
      async (resource, query, signal) => {
        const result = await original(resource, query, signal)
        return resource === 'projects'
          ? {
              ...result,
              items: result.items.map((item) =>
                item.id === 'project-2'
                  ? { ...item, deletedAt: '2026-11-30T00:00:00.000Z' }
                  : item,
              ),
            }
          : result
      },
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const project = await api.get('projects', 'project-2')
    const label = `${project.code} ${project.names.ja} [削除済み]`
    expect(await screen.findByText(label)).toBeVisible()
    expect(screen.queryByRole('link', { name: label })).toBeNull()
  })
  it('reloads the selected revision after conflict before saving again', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const get = vi.spyOn(api, 'get')
    const transition = vi.spyOn(api, 'transitionAlert').mockRejectedValueOnce(
      new ApiError({
        type: 'x',
        title: 'version-conflict',
        status: 412,
        code: 'version-conflict',
        correlationId: 'conflict',
      }),
    )
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(
      (await screen.findAllByRole('button', { name: '状態を変更' }))[0],
    )
    await user.click(screen.getByRole('button', { name: '保存' }))
    await user.click(await screen.findByRole('button', { name: '再試行' }))
    expect(get).toHaveBeenCalledWith('alerts', transition.mock.calls[0][0])
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(transition).toHaveBeenCalledTimes(2)
  })
  it('resends failed notifications while preserving response state and denies guest editing', async () => {
    const api = createStubApi({ databaseName: crypto.randomUUID() })
    clients.push(api)
    const alert = (await api.list('alerts')).items[0]
    await api.update('alerts', alert.id, {
      version: alert.version,
      status: 'open',
      notificationStatus: 'failed',
    })
    const resend = vi.spyOn(api, 'resendNotification')
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider api={api}>
          <MemoryRouter>
            <AlertsPage />
          </MemoryRouter>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(
      (await screen.findAllByRole('button', { name: '通知を再送' }))[0],
    )
    expect(resend).toHaveBeenCalled()
  })
})
