import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import {
  useApi,
  useCollection,
  useCollectionPages,
  useDelete,
  useEntity,
  usePreferences,
  usePreferenceSaveQueue,
  useSave,
  useSavePreferences,
  useSession,
  useSignIn,
  useSignOut,
  useTerminologySync,
  useSaveTerminology,
} from './hooks'
import { defaultTerminology } from '../i18n/terminology'
import { ApiProvider } from './provider'
import { getConfiguredApi } from './factory'
import type { StubApi } from './stub'
import type { CreateInput } from './types'
import { createStubApi } from './stub'
import { problem } from './errors'

const clients: ReturnType<typeof createStubApi>[] = []
afterEach(async () => {
  for (const api of clients.splice(0)) await api.dispose()
})
function setup() {
  const api = createStubApi({ databaseName: crypto.randomUUID() })
  clients.push(api)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>{children}</ApiProvider>
    </QueryClientProvider>
  )
  return { api, client, wrapper }
}
describe('shared query contracts', () => {
  it('serializes a column change and a view save using the latest preferences', async () => {
    const { api, wrapper } = setup()
    const save = api.savePreferences.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    vi.spyOn(api, 'savePreferences').mockImplementationOnce(async (input) => {
      await gate
      return save(input)
    })
    const hook = renderHook(
      () => ({
        preferences: usePreferences(),
        columns: usePreferenceSaveQueue('columns-test'),
        save: useSavePreferences(),
      }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.preferences.data).toBeDefined(),
    )
    act(() => {
      hook.result.current.columns.run({
        build: (latest) => ({
          ...latest,
          columns: { ...latest.columns, processes: ['name'] },
        }),
      })
    })
    await waitFor(() => expect(api.savePreferences).toHaveBeenCalledTimes(1))
    let saving!: Promise<unknown>
    act(() => {
      saving = hook.result.current.save.mutateAsync((latest) => ({
        ...latest,
        views: [
          ...latest.views,
          {
            id: 'view-1',
            name: 'Test view',
            resource: 'processes',
            filters: {},
            columns: ['name'],
            mode: 'list',
          },
        ],
      }))
    })
    await act(async () => {
      release()
      await saving
    })
    expect(await api.getPreferences()).toMatchObject({
      columns: { processes: ['name'] },
      views: expect.arrayContaining([
        expect.objectContaining({ id: 'view-1', name: 'Test view' }),
      ]),
    })
  })

  it('retries a preference conflict on the latest server version', async () => {
    const { api, wrapper } = setup()
    vi.spyOn(api, 'savePreferences').mockRejectedValueOnce(
      problem(412, 'version-conflict'),
    )
    const hook = renderHook(
      () => ({ preferences: usePreferences(), save: useSavePreferences() }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.preferences.data).toBeDefined(),
    )
    await act(() =>
      hook.result.current.save.mutateAsync((latest) => ({
        ...latest,
        theme: 'dark',
      })),
    )
    expect(api.savePreferences).toHaveBeenCalledTimes(2)
    expect(await api.getPreferences()).toMatchObject({ theme: 'dark' })
  })
  it('keeps other saves waiting while a conflict is refreshed and retried', async () => {
    const { api, wrapper } = setup()
    const hook = renderHook(
      () => ({ preferences: usePreferences(), save: useSavePreferences() }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.preferences.data).toBeDefined(),
    )
    const initial = hook.result.current.preferences.data!
    await api.savePreferences({ ...initial, locale: 'en' })
    const get = api.getPreferences.bind(api)
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const refresh = vi
      .spyOn(api, 'getPreferences')
      .mockImplementation(async () => {
        await gate
        return get()
      })
    const saves = vi.spyOn(api, 'savePreferences')
    let first!: Promise<unknown>
    let second!: Promise<unknown>
    act(() => {
      first = hook.result.current.save.mutateAsync((latest) => ({
        ...latest,
        theme: 'dark',
      }))
    })
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    act(() => {
      second = hook.result.current.save.mutateAsync((latest) => ({
        ...latest,
        density: 'compact',
      }))
    })
    expect(saves).toHaveBeenCalledTimes(1)
    await act(async () => {
      release()
      await Promise.all([first, second])
    })
    expect(saves.mock.calls.map(([input]) => input.version)).toEqual([
      initial.version,
      initial.version + 1,
      initial.version + 2,
    ])
    expect(await get()).toMatchObject({
      locale: 'en',
      theme: 'dark',
      density: 'compact',
    })
  })
  it.each(['success', 'conflict'])(
    'discards queued saves after sign out when the old request returns %s',
    async (outcome) => {
      const { api, client, wrapper } = setup()
      const original = await api.getPreferences()
      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      vi.spyOn(api, 'savePreferences').mockImplementation(async (input) => {
        await gate
        if (outcome === 'conflict') throw problem(412, 'version-conflict')
        return { ...input, version: input.version + 1 }
      })
      vi.spyOn(api, 'signOut').mockResolvedValue()
      const hook = renderHook(
        () => ({
          preferences: usePreferences(),
          columns: usePreferenceSaveQueue('old-columns'),
          save: useSavePreferences(),
          signOut: useSignOut(),
        }),
        { wrapper },
      )
      await waitFor(() =>
        expect(hook.result.current.preferences.data).toBeDefined(),
      )
      let saving!: Promise<unknown>
      act(() => {
        saving = hook.result.current.save.mutateAsync((latest) => ({
          ...latest,
          theme: 'dark',
        }))
      })
      await waitFor(() => expect(api.savePreferences).toHaveBeenCalledTimes(1))
      let another!: Promise<unknown>
      act(() => {
        another = hook.result.current.save.mutateAsync((latest) => ({
          ...latest,
          locale: 'en',
        }))
        hook.result.current.columns.run({
          build: (latest) => ({ ...latest, columns: { private: ['old'] } }),
        })
      })
      const settled = Promise.allSettled([saving, another])
      const nextUser = { ...original, theme: 'light' as const }
      vi.spyOn(api, 'getPreferences').mockResolvedValue(nextUser)
      await act(() => hook.result.current.signOut.mutateAsync())
      act(() => client.setQueryData(['preferences'], nextUser))
      await act(async () => {
        release()
        await settled
      })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(api.savePreferences).toHaveBeenCalledTimes(1)
      expect(client.getQueryData(['preferences'])).toEqual(nextUser)
    },
  )
  it('keeps polling the company term and refreshes other labels when it changes elsewhere', async () => {
    const { api, client, wrapper } = setup()
    let terms = defaultTerminology
    vi.spyOn(api, 'getTerminology').mockImplementation(async () => terms)
    const apply = vi.fn()
    renderHook(() => useTerminologySync(apply), { wrapper })
    await waitFor(() => expect(apply).toHaveBeenCalledWith(defaultTerminology))
    const observer = client.getQueryCache().find({ queryKey: ['terminology'] })!
      .observers[0]
    expect(observer.options.refetchInterval).toBeGreaterThan(0)
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    await act(() => client.refetchQueries({ queryKey: ['terminology'] }))
    expect(invalidate).not.toHaveBeenCalled()
    terms = {
      version: 1,
      ja: { project: '工事' },
      en: { project: 'Construction', projects: 'Constructions' },
    }
    await act(() => client.refetchQueries({ queryKey: ['terminology'] }))
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(terms))
    expect(invalidate).toHaveBeenCalledTimes(1)
  })
  it('keeps a saved company term when an older fetch finishes later', async () => {
    const { api, client, wrapper } = setup()
    const saved = {
      version: 1,
      ja: { project: '工事' },
      en: { project: 'Construction', projects: 'Constructions' },
    }
    let finishFetch: (terms: typeof defaultTerminology) => void = () => {}
    vi.spyOn(api, 'getTerminology').mockImplementation(
      () => new Promise((resolve) => (finishFetch = resolve)),
    )
    vi.spyOn(api, 'saveTerminology').mockResolvedValue(saved)
    const apply = vi.fn()
    renderHook(() => useTerminologySync(apply), { wrapper })
    const save = renderHook(() => useSaveTerminology(), { wrapper })
    await waitFor(() => expect(api.getTerminology).toHaveBeenCalled())
    await act(() => save.result.current.mutateAsync(defaultTerminology))
    await act(async () => finishFetch(defaultTerminology))
    expect(client.getQueryData(['terminology'])).toEqual(saved)
    await waitFor(() => expect(apply).toHaveBeenLastCalledWith(saved))
  })
  it('fetches the company term again after signing in', async () => {
    const { api, wrapper } = setup()
    const terms = {
      version: 1,
      ja: { project: '工事' },
      en: { project: 'Construction', projects: 'Constructions' },
    }
    const getTerminology = vi
      .spyOn(api, 'getTerminology')
      .mockRejectedValueOnce(new Error('unauthorized'))
      .mockResolvedValue(terms)
    const apply = vi.fn()
    renderHook(() => useTerminologySync(apply), { wrapper })
    const signIn = renderHook(() => useSignIn(), { wrapper })
    await waitFor(() => expect(getTerminology).toHaveBeenCalledTimes(1))
    await act(() => signIn.result.current.mutateAsync())
    await waitFor(() => expect(apply).toHaveBeenCalledWith(terms))
  })
  it('refreshes linked collections after mutation and exposes standard results', async () => {
    const { wrapper } = setup()
    const hook = renderHook(
      () => ({
        query: useCollection('processes', { projectId: 'project-1' }),
        save: useSave('processes'),
      }),
      { wrapper },
    )
    await waitFor(() => expect(hook.result.current.query.isSuccess).toBe(true))
    const row = hook.result.current.query.data!.items.find(
      (row) => row.id === 'process-1-3',
    )!
    await act(async () => {
      await hook.result.current.save.mutateAsync({
        id: row.id,
        input: { version: row.version, name: 'Edited' },
      })
    })
    await waitFor(() =>
      expect(
        hook.result.current.query.data!.items.find((item) => item.id === row.id)
          ?.name,
      ).toBe('Edited'),
    )
    hook.unmount()
  })
  it('refetches a collection whose initial fetch started before the mutation', async () => {
    const { api, client, wrapper } = setup()
    const list = api.list.bind(api)
    const filters = { projectId: 'project-1' }
    const before = await list('processes', filters)
    const row = before.items[0]
    let finishStale: () => void = () => {}
    let finishFresh: (page: typeof before) => void = () => {}
    vi.spyOn(api, 'list')
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishStale = () => resolve(before))),
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishFresh = resolve)),
      )
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const hook = renderHook(
      () => ({
        query: useCollection('processes', filters),
        save: useSave('processes'),
      }),
      { wrapper },
    )
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1))
    let saving!: Promise<unknown>
    act(() => {
      saving = hook.result.current.save.mutateAsync({
        id: row.id,
        input: { version: row.version, name: 'Edited' },
      })
    })
    // The write has committed and the refresh has started; only now does the
    // fetch that began before the write deliver its outdated page.
    await waitFor(() => expect(invalidate).toHaveBeenCalled())
    await act(async () => finishStale())
    expect(api.list).toHaveBeenCalledTimes(2)
    await act(async () => {
      finishFresh(await list('processes', filters))
      await saving
    })
    await waitFor(() =>
      expect(
        hook.result.current.query.data?.items.find((item) => item.id === row.id)
          ?.name,
      ).toBe('Edited'),
    )
  })
  it('follows collection cursors until every page is loaded', async () => {
    const { api, wrapper } = setup()
    const all = await api.list('projects')
    const [first, second] = all.items
    const list = vi
      .spyOn(api, 'list')
      .mockImplementation(async (_resource, filters) =>
        filters?.cursor
          ? { ...all, items: [second], nextCursor: null }
          : { ...all, items: [first], nextCursor: 'next' },
      )
    const hook = renderHook(() => useCollectionPages('projects'), { wrapper })
    await waitFor(() => expect(hook.result.current.isSuccess).toBe(true))
    expect(hook.result.current.data?.map((row) => row.id)).toEqual([
      first.id,
      second.id,
    ])
    expect(list).toHaveBeenLastCalledWith(
      'projects',
      { cursor: 'next' },
      expect.anything(),
    )
    hook.unmount()
  })
  it('clears cached private data and persists signed-out session', async () => {
    const { wrapper, api, client } = setup()
    client.setQueryData(['workspace', 'projects'], { private: true })
    const hook = renderHook(
      () => ({ session: useSession(), signOut: useSignOut() }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.session.data?.authenticated).toBe(true),
    )
    await act(async () => {
      await hook.result.current.signOut.mutateAsync()
    })
    expect(client.getQueryData(['workspace', 'projects'])).toBeUndefined()
    expect(await api.getSession()).toEqual({ authenticated: false, user: null })
    await expect(api.list('projects')).rejects.toMatchObject({
      problem: { status: 401 },
    })
    hook.unmount()
  })
  it('supports entity queries, creation, deletion and personal preference mutations through shared hooks', async () => {
    const { wrapper, api } = setup()
    const hook = renderHook(
      () => ({
        entity: useEntity('processes', 'process-1-3'),
        disabled: useEntity('processes', undefined),
        collection: useCollection('processes', { projectId: 'project-1' }),
        preferences: usePreferences(),
        save: useSave('processes'),
        remove: useDelete('processes'),
        savePreferences: useSavePreferences(),
      }),
      { wrapper },
    )
    await waitFor(() =>
      expect(
        hook.result.current.entity.isSuccess &&
          hook.result.current.preferences.isSuccess,
      ).toBe(true),
    )
    expect(hook.result.current.disabled.fetchStatus).toBe('idle')
    const original = hook.result.current.entity.data!
    const input = Object.fromEntries(
      Object.entries(original).filter(
        ([key]) => !['id', 'version', 'updatedAt', 'deletedAt'].includes(key),
      ),
    ) as CreateInput<'processes'>
    let created = original
    await act(async () => {
      created = await hook.result.current.save.mutateAsync({
        input: {
          ...input,
          name: 'Created through hook',
          code: 'HOOK-NEW',
          parentId: null,
          wbsId: null,
        },
      })
    })
    await waitFor(() =>
      expect(
        hook.result.current.collection.data!.items.some(
          (row) => row.id === created.id,
        ),
      ).toBe(true),
    )
    await act(async () => {
      await hook.result.current.remove.mutateAsync({
        id: created.id,
        version: created.version,
      })
    })
    await waitFor(() =>
      expect(
        hook.result.current.collection.data!.items.some(
          (row) => row.id === created.id,
        ),
      ).toBe(false),
    )
    await act(async () => {
      await hook.result.current.savePreferences.mutateAsync((latest) => ({
        ...latest,
        locale: 'en',
        theme: 'dark',
      }))
    })
    await waitFor(() =>
      expect(hook.result.current.preferences.data).toMatchObject({
        locale: 'en',
        theme: 'dark',
      }),
    )
    expect(await api.getPreferences()).toMatchObject({
      locale: 'en',
      theme: 'dark',
    })
    hook.unmount()
  })
  it('signs in explicitly after signed-out session without retaining private query entries', async () => {
    const { api, client, wrapper } = setup()
    await api.signOut()
    const hook = renderHook(
      () => ({ session: useSession(), signIn: useSignIn() }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.session.data?.authenticated).toBe(false),
    )
    client.setQueryData(['workspace', 'projects'], { stale: true })
    await act(async () => {
      await hook.result.current.signIn.mutateAsync()
    })
    await waitFor(() =>
      expect(hook.result.current.session.data?.authenticated).toBe(true),
    )
    expect(client.getQueryData(['workspace', 'projects'])).toBeUndefined()
    hook.unmount()
  })
  it('polls pending entity and collection jobs until persisted export completion', async () => {
    const { api, wrapper } = setup()
    const job = await api.createExport({
      projectId: 'project-1',
      name: 'Output',
      format: 'csv',
      content: 'code\n0001',
      fileName: 'output.csv',
      mediaType: 'text/csv',
      idempotencyKey: 'query-export',
    })
    const hook = renderHook(
      () => ({
        job: useEntity('jobs', job.id),
        jobs: useCollection('jobs'),
        empty: useCollection('jobs', { projectId: 'project-2' }),
        completed: useEntity('jobs', 'job-1'),
      }),
      { wrapper },
    )
    await waitFor(() =>
      expect(hook.result.current.job.data?.status).toBe('running'),
    )
    await waitFor(
      () => expect(hook.result.current.job.data?.status).toBe('completed'),
      { timeout: 3000 },
    )
    expect(hook.result.current.completed.data?.status).toBe('completed')
    expect(hook.result.current.empty.data?.items).toEqual([])
    hook.unmount()
  })
  it('requires a provider and supports explicitly configured stub mode at the application boundary', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(() => renderHook(() => useApi())).toThrow(
        'ApiProvider is required',
      )
    } finally {
      error.mockRestore()
    }
    vi.stubEnv('VITE_API_MODE', 'stub')
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ApiProvider>{children}</ApiProvider>
      </QueryClientProvider>
    )
    const hook = renderHook(() => useSession(), { wrapper })
    try {
      await waitFor(() =>
        expect(hook.result.current.data?.authenticated).toBe(true),
      )
    } finally {
      hook.unmount()
      await (getConfiguredApi() as StubApi).dispose()
      vi.unstubAllEnvs()
    }
  })
})
