import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiProvider,
  createWorkspaceApi,
  type Preferences,
  type Session,
  type WorkspaceApi,
  usePreferencesSaving,
  useSavePreferences,
} from '../shared/api'
import { problem } from '../shared/api/errors'
import { DataTable, Timeline } from '../shared/ui'
import { ColumnWidthField } from '../features/processes/ColumnWidthField'
import { AppProviders } from './AppProviders'
import { PreferenceColumnWidthsProvider } from './PreferenceColumnWidthsProvider'

const rows = [{ id: 'a', code: 'A-1', name: 'Alpha', amount: 3 }]
const columns = [
  { key: 'code', label: 'Code', kind: 'code' as const, width: 110 },
  { key: 'name', label: 'Name', kind: 'name' as const, grow: true },
  { key: 'amount', label: 'Amount', kind: 'number' as const },
]
const resizer = (name: string) =>
  within(screen.getByRole('columnheader', { name })).getByRole('separator')

// Saves still running when a test ends; awaited so none settles after the
// test environment is gone.
const inFlight = new Set<Promise<unknown>>()
afterEach(async () => {
  await Promise.allSettled([...inFlight])
  inFlight.clear()
})

// Preferences kept per signed-in user, saved with optimistic versions.
async function fakeApi() {
  const stub = createWorkspaceApi('stub')
  const initial = await stub.getPreferences()
  const store = new Map<string, Preferences>([
    ['user-1', { ...initial, version: 1 }],
    ['user-2', { ...initial, version: 1 }],
  ])
  const state = { user: 'user-1', failure: false, delay: 20 }
  const saves: Preferences[] = []
  const save = async (input: Preferences) => {
    saves.push(input)
    await new Promise((resolve) => setTimeout(resolve, state.delay))
    if (state.failure) throw problem(500, 'server-error')
    const previous = store.get(state.user)!
    if (input.version !== previous.version)
      throw problem(412, 'version-conflict')
    const saved = { ...input, version: previous.version + 1 }
    store.set(state.user, saved)
    return saved
  }
  const overrides: Partial<WorkspaceApi> = {
    getSession: async (): Promise<Session> => ({
      authenticated: true,
      user: {
        id: state.user,
        name: state.user,
        email: `${state.user}@example.com`,
        initials: 'U',
        photoUrl: null,
      } as Session['user'],
    }),
    getPreferences: async () => store.get(state.user)!,
    savePreferences: (input) => {
      const request = save(input)
      inFlight.add(request)
      return request
    },
  }
  const api = new Proxy(stub, {
    get(target, key, receiver) {
      if (key in overrides) return overrides[key as keyof WorkspaceApi]
      const value = Reflect.get(target, key, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return { api, store, state, saves }
}

function renderWithPreferences(api: WorkspaceApi, client: QueryClient) {
  return render(
    <AppProviders queryClient={client}>
      <ApiProvider api={api}>
        <PreferenceColumnWidthsProvider>
          <DataTable
            tableId="sample"
            rows={rows}
            rowKey={(row) => row.id}
            columns={[
              ...columns,
              { key: 'actions', label: 'Actions', kind: 'actions' as const },
            ]}
          />
        </PreferenceColumnWidthsProvider>
      </ApiProvider>
    </AppProviders>,
  )
}

const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

describe('resizable table columns', () => {
  it('resizes by keyboard and drag, then restores the initial widths', async () => {
    render(
      <DataTable
        tableId="test"
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        onSelectionChange={() => {}}
      />,
    )
    const table = screen.getByRole('table')
    const code = resizer('Code')
    expect(code).toHaveAttribute('aria-valuenow', '110')
    expect(code).toHaveAttribute('aria-valuetext', 'Codeの列幅 110px')
    expect(table).not.toHaveAttribute('data-resized')
    expect(
      screen.queryByRole('button', { name: '列幅を元に戻す' }),
    ).not.toBeInTheDocument()

    fireEvent.keyDown(code, { key: 'ArrowRight' })
    expect(code).toHaveAttribute('aria-valuenow', '120')
    fireEvent.keyDown(code, { key: 'ArrowLeft', shiftKey: true })
    expect(code).toHaveAttribute('aria-valuenow', '72')
    expect(table).toHaveAttribute('data-resized', 'true')
    expect(table.style.tableLayout).toBe('fixed')
    const cols = table.querySelectorAll('col')
    expect(cols[0].style.width).toBe('40px')
    expect(cols[1].style.width).toBe('72px')
    // The growing column keeps taking the remaining width.
    expect(cols[2].style.width).toBe('')

    const amount = resizer('Amount')
    fireEvent.pointerDown(amount, { button: 0, clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(amount, { clientX: 180, pointerId: 1 })
    fireEvent.pointerUp(amount, { clientX: 180, pointerId: 1 })
    expect(amount).toHaveAttribute('aria-valuenow', '200')

    fireEvent.doubleClick(code)
    expect(code).toHaveAttribute('aria-valuenow', '110')
    await userEvent.click(
      screen.getByRole('button', { name: '列幅を元に戻す' }),
    )
    expect(table).not.toHaveAttribute('data-resized')
    expect(
      screen.queryByRole('button', { name: '列幅を元に戻す' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the actions column out of resizing and other columns above their minimum', () => {
    render(
      <DataTable
        tableId="test"
        rows={rows}
        rowKey={(row) => row.id}
        columns={[
          ...columns,
          { key: 'actions', label: 'Actions', kind: 'actions' as const },
        ]}
        columnWidths={{ amount: 10, actions: 10 }}
      />,
    )
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeVisible()
    expect(
      within(screen.getByRole('columnheader', { name: 'Actions' })).queryByRole(
        'separator',
      ),
    ).not.toBeInTheDocument()
    expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '64')
    expect(resizer('Amount')).toHaveAttribute('aria-valuemin', '64')
    const cols = screen.getByRole('table').querySelectorAll('col')
    expect(cols[2].style.width).toBe('64px')
    expect(cols[3].style.width).not.toBe('10px')
    fireEvent.keyDown(resizer('Code'), { key: 'Home' })
    expect(resizer('Code')).toHaveAttribute('aria-valuemin', '72')
  })

  it('hands controlled widths back to the screen', () => {
    const change = vi.fn()
    render(
      <DataTable
        tableId="test"
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        columnWidths={{ amount: 150, hidden: 90 }}
        onColumnWidthsChange={change}
      />,
    )
    expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '150')
    fireEvent.keyDown(resizer('Amount'), { key: 'Delete' })
    expect(change).toHaveBeenLastCalledWith({ hidden: 90 })
  })

  it('saves widths per table and shows them again after remounting', async () => {
    const { api, store } = await fakeApi()
    const view = renderWithPreferences(api, newClient())
    await screen.findByRole('table')
    fireEvent.keyDown(resizer('Amount'), { key: 'Home' })
    await waitFor(() =>
      expect(store.get('user-1')!.tableColumnWidths?.sample).toMatchObject({
        amount: 64,
      }),
    )
    view.unmount()
    renderWithPreferences(api, newClient())
    await waitFor(() =>
      expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '64'),
    )
    await userEvent.click(
      screen.getByRole('button', { name: '列幅を元に戻す' }),
    )
    await waitFor(() =>
      expect(store.get('user-1')!.tableColumnWidths?.sample).toBeUndefined(),
    )
  })

  it('keeps the last of rapid changes, even when another save got in first', async () => {
    const { api, store, saves } = await fakeApi()
    const client = newClient()
    renderWithPreferences(api, client)
    await waitFor(() =>
      expect(client.getQueryData(['preferences'])).toBeTruthy(),
    )
    const amount = resizer('Amount')
    fireEvent.keyDown(amount, { key: 'Home' })
    await waitFor(() => expect(saves).toHaveLength(1))
    // Changes while the first save is in flight, plus a save from elsewhere.
    // Key repeats arrive as separate tasks.
    for (let index = 0; index < 5; index++) {
      fireEvent.keyDown(amount, { key: 'ArrowRight' })
      await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
    }
    await waitFor(() => expect(store.get('user-1')!.version).toBe(2))
    await act(() =>
      api.savePreferences({ ...store.get('user-1')!, locale: 'en' }),
    )
    await waitFor(
      () =>
        expect(store.get('user-1')!.tableColumnWidths?.sample).toMatchObject({
          amount: 114,
        }),
      { timeout: 3000 },
    )
    expect(store.get('user-1')!.locale).toBe('en')
    expect(amount).toHaveAttribute('aria-valuenow', '114')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows when widths could not be saved and retries', async () => {
    const { api, store, state } = await fakeApi()
    const client = newClient()
    renderWithPreferences(api, client)
    await waitFor(() =>
      expect(client.getQueryData(['preferences'])).toBeTruthy(),
    )
    state.failure = true
    fireEvent.keyDown(resizer('Amount'), { key: 'Home' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '列幅を保存できませんでした。',
    )
    state.failure = false
    await userEvent.click(
      within(screen.getByRole('alert')).getByRole('button', { name: '再試行' }),
    )
    await waitFor(() =>
      expect(store.get('user-1')!.tableColumnWidths?.sample).toMatchObject({
        amount: 64,
      }),
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not carry widths over to the next user who signs in', async () => {
    const { api, store, state, saves } = await fakeApi()
    const client = newClient()
    renderWithPreferences(api, client)
    await waitFor(() => expect(client.getQueryData(['session'])).toBeTruthy())
    await waitFor(() =>
      expect(client.getQueryData(['preferences'])).toBeTruthy(),
    )
    fireEvent.keyDown(resizer('Amount'), { key: 'Home' })
    await waitFor(() =>
      expect(resizer('Amount')).toHaveAttribute('aria-valuenow', '64'),
    )
    // Sign out and in as another user before the change is saved.
    state.user = 'user-2'
    act(() => {
      client.clear()
    })
    await act(() => client.refetchQueries())
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '列幅を元に戻す' }),
      ).toBeNull(),
    )
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(saves).toHaveLength(0)
    expect(store.get('user-2')!.tableColumnWidths).toBeUndefined()
    expect(store.get('user-1')!.tableColumnWidths).toBeUndefined()
    expect(screen.getByRole('table')).not.toHaveAttribute('data-resized')
  })
})

describe('column width field', () => {
  it('saves once when committed, within the allowed range', async () => {
    const commit = vi.fn()
    render(
      <ColumnWidthField label="Width" value={140} min={64} onCommit={commit} />,
    )
    const field = screen.getByLabelText('Width')
    await userEvent.clear(field)
    await userEvent.type(field, '99999')
    expect(commit).not.toHaveBeenCalled()
    await userEvent.type(field, '{Enter}')
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenLastCalledWith(1600)
    await userEvent.clear(field)
    await userEvent.type(field, '2')
    fireEvent.blur(field)
    expect(commit).toHaveBeenLastCalledWith(64)
  })
})

describe('gantt label columns', () => {
  it('resizes each label column and restores the initial widths', async () => {
    render(
      <Timeline
        rows={[
          {
            id: 'r1',
            label: 'Work',
            start: '2026-11-02',
            end: '2026-11-04',
            labelValues: { code: 'P-1', name: 'Work' },
          },
        ]}
        start="2026-11-01"
        end="2026-11-10"
        labelColumns={[
          { id: 'code', label: 'Code' },
          { id: 'name', label: 'Name' },
        ]}
        labelColumnsId="gantt"
      />,
    )
    const region = screen.getByRole('region')
    const separators = screen.getAllByRole('separator')
    expect(separators).toHaveLength(2)
    expect(region.style.getPropertyValue('--label-columns')).toBe(
      'minmax(0px, 1fr) minmax(0px, 1fr)',
    )
    fireEvent.keyDown(separators[0], { key: 'End' })
    fireEvent.keyDown(separators[1], { key: 'ArrowRight' })
    expect(region.style.getPropertyValue('--label-columns')).toBe('600px 58px')
    expect(separators[0]).toHaveAttribute('aria-valuenow', '600')
    expect(separators[0]).toHaveAttribute('aria-valuetext', 'Codeの列幅 600px')
    // The pane grows so the changed columns stay visible.
    expect(region.style.getPropertyValue('--label-width')).toBe('706px')
    fireEvent.keyDown(separators[1], { key: 'Delete' })
    expect(region.style.getPropertyValue('--label-columns')).toBe(
      '600px minmax(48px, 1fr)',
    )
    await userEvent.click(
      screen.getByRole('button', { name: '列幅を元に戻す' }),
    )
    expect(region.style.getPropertyValue('--label-columns')).toBe(
      'minmax(0px, 1fr) minmax(0px, 1fr)',
    )
  })
  it('limits the label columns to what the widest pane can show', () => {
    render(
      <Timeline
        rows={[]}
        start="2026-11-01"
        end="2026-11-10"
        labelColumns={['a', 'b', 'c', 'd'].map((id) => ({ id, label: id }))}
        labelColumnsId="gantt"
      />,
    )
    const region = screen.getByRole('region')
    for (const separator of screen.getAllByRole('separator'))
      fireEvent.keyDown(separator, { key: 'End' })
    expect(region.style.getPropertyValue('--label-columns')).toBe(
      '600px 200px 48px 48px',
    )
    expect(region.style.getPropertyValue('--label-width')).toBe('960px')
    expect(screen.getAllByRole('separator')[1]).toHaveAttribute(
      'aria-valuemax',
      '200',
    )
  })
})

describe('column width save failures', () => {
  it('shows the failure only for the table or gantt whose widths failed', async () => {
    const { api, state, store } = await fakeApi()
    const client = newClient()
    render(
      <AppProviders queryClient={client}>
        <ApiProvider api={api}>
          <PreferenceColumnWidthsProvider>
            <section aria-label="first">
              <DataTable
                tableId="sample"
                rows={rows}
                rowKey={(row) => row.id}
                columns={columns}
              />
            </section>
            <section aria-label="second">
              <DataTable
                tableId="other"
                rows={rows}
                rowKey={(row) => row.id}
                columns={columns}
              />
            </section>
            <section aria-label="gantt">
              <Timeline
                rows={[]}
                start="2026-11-01"
                end="2026-11-10"
                labelColumns={[{ id: 'code', label: 'Code' }]}
                labelColumnsId="gantt"
              />
            </section>
          </PreferenceColumnWidthsProvider>
        </ApiProvider>
      </AppProviders>,
    )
    await waitFor(() =>
      expect(client.getQueryData(['preferences'])).toBeTruthy(),
    )
    state.failure = true
    const first = screen.getByRole('region', { name: 'first' })
    fireEvent.keyDown(
      within(
        within(first).getByRole('columnheader', { name: 'Amount' }),
      ).getByRole('separator'),
      { key: 'Home' },
    )
    expect(await within(first).findByRole('alert')).toHaveTextContent(
      '列幅を保存できませんでした。',
    )
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    const gantt = screen.getByRole('region', { name: 'gantt' })
    fireEvent.keyDown(within(gantt).getByRole('separator'), { key: 'End' })
    expect(await within(gantt).findByRole('alert')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'second' })).queryByRole(
        'alert',
      ),
    ).toBeNull()
    state.failure = false
    await userEvent.click(within(gantt).getByRole('button', { name: '再試行' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    await waitFor(() =>
      expect(store.get('user-1')!.tableColumnWidths?.gantt).toBeDefined(),
    )
  })
})

describe('column width saves in the preference save queue', () => {
  // Saves another preference the way the column pickers do.
  function OtherSave() {
    const save = useSavePreferences()
    const { saving, run } = usePreferencesSaving()
    return (
      <button
        type="button"
        data-saving={saving}
        onClick={() =>
          run((preferences) =>
            save.mutate({
              ...preferences,
              locale: preferences.locale === 'en' ? 'ja' : 'en',
            }),
          )
        }
      >
        Other save
      </button>
    )
  }

  it('saves widths and other preferences one at a time with the latest version', async () => {
    const { api, store, state, saves } = await fakeApi()
    const client = newClient()
    render(
      <AppProviders queryClient={client}>
        <ApiProvider api={api}>
          <PreferenceColumnWidthsProvider>
            <OtherSave />
            <DataTable
              tableId="sample"
              rows={rows}
              rowKey={(row) => row.id}
              columns={columns}
            />
          </PreferenceColumnWidthsProvider>
        </ApiProvider>
      </AppProviders>,
    )
    await waitFor(() =>
      expect(client.getQueryData(['preferences'])).toBeTruthy(),
    )
    const other = screen.getByRole('button', { name: 'Other save' })
    state.delay = 600
    // A width change waits for a preference save already in flight.
    fireEvent.click(other)
    fireEvent.keyDown(resizer('Amount'), { key: 'Home' })
    await waitFor(() => expect(other).toHaveAttribute('data-saving', 'true'))
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
    expect(saves).toHaveLength(1)
    await waitFor(() => expect(saves).toHaveLength(2), { timeout: 2000 })
    // A save requested while the width save runs waits for it.
    expect(other).toHaveAttribute('data-saving', 'true')
    fireEvent.click(other)
    expect(saves).toHaveLength(2)
    await waitFor(() => expect(store.get('user-1')!.version).toBe(4), {
      timeout: 2000,
    })
    expect(saves.map((save) => save.version)).toEqual([1, 2, 3])
    expect(store.get('user-1')!.tableColumnWidths?.sample).toMatchObject({
      amount: 64,
    })
    expect(store.get('user-1')!.locale).toBe('ja')
    await waitFor(() => expect(other).toHaveAttribute('data-saving', 'false'))
  })
})
