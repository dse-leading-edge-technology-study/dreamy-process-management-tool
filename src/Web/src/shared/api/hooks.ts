import {
  useContext,
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react'
import {
  type InvalidateQueryFilters,
  type QueryClient,
  MutationObserver,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type {
  CreateInput,
  ListFilters,
  Preferences,
  ProcessIconSettings,
  ResourceMap,
  ResourceName,
  Terminology,
  UpdateInput,
  WorkspaceApi,
} from './types'
import { ApiContext } from './context'
import { ApiError } from './errors'

export function useApi(): WorkspaceApi {
  const api = useContext(ApiContext)
  if (!api) throw new Error('ApiProvider is required.')
  return api
}
export function useCollection<K extends ResourceName>(
  resource: K,
  filters?: ListFilters,
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', resource, filters ?? {}],
    queryFn: ({ signal }) => api.list(resource, filters, signal),
    // Keep the filters applied to the current page separate from unsaved inputs.
    select: (page) => ({ ...page, appliedFilters: filters ?? {} }),
    refetchInterval:
      resource === 'jobs'
        ? (query) =>
            query.state.data?.items.some(
              (row) =>
                'status' in row &&
                (row.status === 'pending' || row.status === 'running'),
            )
              ? 1000
              : false
        : false,
  })
}
export function useCollectionPages<K extends ResourceName>(
  resource: K,
  filters?: Omit<ListFilters, 'cursor'>,
  enabled = true,
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', resource, 'all-pages', filters ?? {}],
    enabled,
    queryFn: async ({ signal }) => {
      const items: ResourceMap[K][] = []
      let cursor: string | undefined
      do {
        const page = await api.list(
          resource,
          cursor ? { ...filters, cursor } : filters,
          signal,
        )
        items.push(...page.items)
        cursor = page.nextCursor ?? undefined
      } while (cursor)
      return items
    },
  })
}
export function useEntity<K extends ResourceName>(
  resource: K,
  id: string | undefined,
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', resource, id],
    queryFn: ({ signal }) => api.get(resource, id!, signal),
    enabled: Boolean(id),
    refetchInterval:
      resource === 'jobs'
        ? (query) =>
            query.state.data &&
            'status' in query.state.data &&
            ['pending', 'running'].includes(String(query.state.data.status))
              ? 1000
              : false
        : false,
  })
}
/**
 * Invalidates queries after a write. Invalidation alone reuses an initial
 * fetch that is still in flight (cancelRefetch only applies to queries that
 * already have data), so a response requested before the write could be shown
 * as the fresh result. Cancel those fetches first so the refetch sees the
 * write. Use this instead of calling `invalidateQueries` directly.
 */
export async function invalidateFresh(
  client: QueryClient,
  filters: InvalidateQueryFilters,
) {
  await client.cancelQueries({
    ...filters,
    predicate: (query) =>
      query.state.data === undefined && (filters.predicate?.(query) ?? true),
  })
  // eslint-disable-next-line no-restricted-syntax -- the single allowed call site
  await client.invalidateQueries(filters)
}
export type SaveVariables<K extends ResourceName> =
  | { id?: undefined; input: CreateInput<K> }
  | { id: string; input: UpdateInput<K> }
export function useSave<K extends ResourceName>(resource: K) {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: (variables: SaveVariables<K>) =>
      variables.id === undefined
        ? api.create(resource, variables.input as CreateInput<K>)
        : api.update(resource, variables.id, variables.input as UpdateInput<K>),
    onSuccess: () => invalidateFresh(client, { queryKey: ['workspace'] }),
    retry: false,
  })
}
export function useDelete<K extends ResourceName>(resource: K) {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.delete(resource, id, version),
    onSuccess: () => invalidateFresh(client, { queryKey: ['workspace'] }),
    retry: false,
  })
}
export function usePreferences() {
  const api = useApi()
  return useQuery({
    queryKey: ['preferences'],
    queryFn: ({ signal }) => api.getPreferences(signal),
  })
}
const savePreferencesKey = ['save-preferences']
export function useSavePreferences() {
  const api = useApi(),
    client = useQueryClient()
  const mutation = useMutation({
    mutationKey: savePreferencesKey,
    mutationFn: ({
      build,
      generation,
    }: {
      build: (latest: Preferences) => Preferences
      generation: number
    }) => serializePreferenceSave(client, api, build, generation),
    retry: false,
  })
  return {
    ...mutation,
    mutate: (build: (latest: Preferences) => Preferences) =>
      mutation.mutate({ build, generation: preferenceGeneration(client) }),
    mutateAsync: (build: (latest: Preferences) => Preferences) =>
      mutation.mutateAsync({ build, generation: preferenceGeneration(client) }),
  }
}

const preferenceLocks = new WeakMap<QueryClient, Promise<void>>()
const preferenceGenerations = new WeakMap<QueryClient, number>()
const preferenceGeneration = (client: QueryClient) =>
  preferenceGenerations.get(client) ?? 0
function assertPreferenceOwner(client: QueryClient, generation: number) {
  if (preferenceGeneration(client) !== generation)
    throw new Error('Preference session changed')
}
function serializePreferenceSave(
  client: QueryClient,
  api: WorkspaceApi,
  build: (latest: Preferences) => Preferences,
  generation: number,
  onSaved?: (saved: Preferences) => void,
) {
  const previous = preferenceLocks.get(client) ?? Promise.resolve()
  const result = previous.then(async () => {
    assertPreferenceOwner(client, generation)
    let latest: Preferences =
      client.getQueryData<Preferences>(['preferences']) ??
      (await api.getPreferences())
    assertPreferenceOwner(client, generation)
    for (let attempt = 0; ; attempt++) {
      try {
        const saved = await api.savePreferences(build(latest))
        assertPreferenceOwner(client, generation)
        if (onSaved) onSaved(saved)
        else client.setQueryData(['preferences'], saved)
        return saved
      } catch (error) {
        if (
          attempt !== 0 ||
          !(error instanceof ApiError) ||
          error.problem.status !== 412
        )
          throw error
        assertPreferenceOwner(client, generation)
        await client.cancelQueries({ queryKey: ['preferences'] })
        assertPreferenceOwner(client, generation)
        latest = await api.getPreferences()
        assertPreferenceOwner(client, generation)
        client.setQueryData(['preferences'], latest)
      }
    }
  })
  const settled = result.then(
    () => undefined,
    () => undefined,
  )
  preferenceLocks.set(client, settled)
  return result
}

export function savePreferencesInQueue(
  client: QueryClient,
  api: WorkspaceApi,
  build: (latest: Preferences) => Preferences,
  onSaved?: (saved: Preferences) => void,
) {
  const generation = preferenceGeneration(client)
  return new MutationObserver<Preferences, unknown, void>(client, {
    mutationKey: savePreferencesKey,
    mutationFn: () =>
      serializePreferenceSave(client, api, build, generation, onSaved),
    retry: false,
  }).mutate()
}
export interface PreferenceSaveRequest {
  // Builds the preferences to send from the latest saved preferences.
  build: (latest: Preferences) => Preferences
  onSuccess?: () => void
  onError?: () => void
}
interface PreferenceSaveSlot {
  queued?: PreferenceSaveRequest
  running?: PreferenceSaveRequest
  error?: unknown
  // The request whose save failed, kept so a retry still works after the
  // screen that made it has closed and opened again.
  failed?: PreferenceSaveRequest
}
interface PreferenceSaveQueue {
  slots: Map<string, PreferenceSaveSlot>
  listeners: Set<() => void>
  api?: WorkspaceApi
  scheduled: boolean
}
const idleSlot: PreferenceSaveSlot = {}
// One queue per QueryClient (not per screen), so a choice waiting for an
// earlier save is still saved after the screen that made it has closed.
const preferenceSaveQueues = new WeakMap<QueryClient, PreferenceSaveQueue>()
function clearPreferenceSaves(client: QueryClient) {
  preferenceGenerations.set(client, preferenceGeneration(client) + 1)
  preferenceLocks.delete(client)
  const queue = preferenceSaveQueues.get(client)
  if (queue) {
    queue.slots.clear()
    queue.listeners.forEach((listener) => listener())
  }
}
function preferenceSaveQueue(client: QueryClient) {
  const existing = preferenceSaveQueues.get(client)
  if (existing) return existing
  const created: PreferenceSaveQueue = {
    slots: new Map(),
    listeners: new Set(),
    scheduled: false,
  }
  preferenceSaveQueues.set(client, created)
  const schedule = () => {
    if (created.scheduled) return
    created.scheduled = true
    queueMicrotask(() => {
      created.scheduled = false
      flushPreferenceSaves(client)
    })
  }
  client.getMutationCache().subscribe(schedule)
  client.getQueryCache().subscribe((event) => {
    if (event.query.queryKey[0] === 'preferences') schedule()
  })
  return created
}
function updateSlot(
  queue: PreferenceSaveQueue,
  id: string,
  change: Partial<PreferenceSaveSlot>,
) {
  queue.slots.set(id, { ...(queue.slots.get(id) ?? idleSlot), ...change })
  queue.listeners.forEach((listener) => listener())
}
function flushPreferenceSaves(client: QueryClient) {
  const queue = preferenceSaveQueue(client)
  const latest = client.getQueryData<Preferences>(['preferences'])
  if (!queue.api || !latest) return
  if ([...queue.slots.values()].some((slot) => slot.running)) return
  for (const [id, slot] of queue.slots) {
    const request = slot.queued
    if (!request) continue
    // A newer choice supersedes an earlier failure, so a retry never sends
    // the older choice over it.
    updateSlot(queue, id, {
      queued: undefined,
      running: request,
      error: undefined,
      failed: undefined,
    })
    const api = queue.api
    const generation = preferenceGeneration(client)
    new MutationObserver<Preferences, unknown, void>(client, {
      mutationKey: savePreferencesKey,
      mutationFn: () =>
        serializePreferenceSave(client, api, request.build, generation),
      retry: false,
    })
      .mutate()
      .then(
        () => {
          if (preferenceGeneration(client) !== generation) return
          if (queue.slots.get(id)?.running === request)
            updateSlot(queue, id, { running: undefined })
          request.onSuccess?.()
          flushPreferenceSaves(client)
        },
        (error: unknown) => {
          if (preferenceGeneration(client) !== generation) return
          // A newer choice is waiting or already being saved; it replaces this
          // one, so this failure is not shown or retried.
          const current = queue.slots.get(id)
          if (current?.running === request)
            updateSlot(
              queue,
              id,
              current.queued
                ? { running: undefined }
                : { running: undefined, error, failed: request },
            )
          request.onError?.()
          flushPreferenceSaves(client)
        },
      )
    return
  }
}
/**
 * Every preference save sends the same version, so a save started while another
 * is in flight fails with 412. `run` queues a save under `id` and sends it with
 * the latest preferences once no other save is running. Only the last request
 * per id is kept, as it reflects the latest choice. The queue belongs to the
 * QueryClient, so queued saves finish even after the screen unmounts.
 */
export function usePreferenceSaveQueue(id: string) {
  const api = useApi(),
    client = useQueryClient()
  // Loads the preferences the queued saves are built from.
  usePreferences()
  const queue = preferenceSaveQueue(client)
  queue.api = api
  const slot = useSyncExternalStore(
    (listener) => {
      queue.listeners.add(listener)
      return () => queue.listeners.delete(listener)
    },
    () => queue.slots.get(id) ?? idleSlot,
  )
  const run = (request: PreferenceSaveRequest) => {
    updateSlot(queue, id, {
      queued: request,
      error: undefined,
      failed: undefined,
    })
    flushPreferenceSaves(client)
  }
  return {
    // This queue has a save waiting or running.
    saving: Boolean(slot.queued ?? slot.running),
    error: slot.error,
    run,
    // Sends the failed request again, built from the latest preferences.
    retry: () => {
      const failed = queue.slots.get(id)?.failed
      if (failed) run(failed)
    },
  }
}
const processIconKey = ['workspace', 'process-icons'] as const
export function useProcessIcons(enabled = true) {
  const api = useApi()
  return useQuery({
    queryKey: processIconKey,
    queryFn: ({ signal }) => api.getProcessIcons(signal),
    enabled,
    refetchInterval: 5 * 60_000,
  })
}
export function useSaveProcessIcons() {
  const api = useApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: ProcessIconSettings) => api.saveProcessIcons(input),
    onSuccess: async (catalog) => {
      await client.cancelQueries({ queryKey: processIconKey })
      client.setQueryData(processIconKey, catalog)
    },
    retry: false,
  })
}

const terminologyRefreshMs = 5 * 60_000
const terminologyQuery = (api: ReturnType<typeof useApi>) => ({
  queryKey: ['terminology'],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.getTerminology(signal),
  staleTime: terminologyRefreshMs,
})
export function useTerminology() {
  return useQuery(terminologyQuery(useApi()))
}
/**
 * Keeps the company term current for this tab: polls for changes saved in
 * other tabs or by other administrators, applies them, and refetches the
 * server-provided labels (such as field names) that embed the term.
 */
export function useTerminologySync(apply: (terminology: Terminology) => void) {
  const client = useQueryClient()
  // Sign-in and sign-out clear the cache, which detaches this long-lived
  // observer; re-rendering attaches it to a fresh query that fetches again.
  const [, reattach] = useReducer((count: number) => count + 1, 0)
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (
          event.type === 'removed' &&
          event.query.queryKey[0] === 'terminology'
        )
          reattach()
      }),
    [client],
  )
  const { data } = useQuery({
    ...terminologyQuery(useApi()),
    refetchInterval: terminologyRefreshMs,
  })
  const applied = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!data) return
    apply(data)
    if (applied.current !== undefined && applied.current !== data.version)
      void invalidateFresh(client, {
        predicate: (query) => query.queryKey[0] !== 'terminology',
      })
    applied.current = data.version
  }, [apply, client, data])
}
export function useSaveTerminology() {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: (input: Terminology) => api.saveTerminology(input),
    // useTerminologySync refreshes the labels that embed the term. Cancel
    // in-flight fetches first so an older response cannot replace the save.
    onSuccess: async (terminology) => {
      await client.cancelQueries({ queryKey: ['terminology'] })
      client.setQueryData(['terminology'], terminology)
    },
    retry: false,
  })
}
export function useSession() {
  const api = useApi()
  return useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) => api.getSession(signal),
    retry: false,
  })
}
export function useSignIn() {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: () => api.signIn(),
    onSuccess: async (session) => {
      clearPreferenceSaves(client)
      client.clear()
      client.setQueryData(['session'], session)
    },
    retry: false,
  })
}
export function openSessionChannel() {
  try {
    if (typeof BroadcastChannel !== 'undefined')
      return new BroadcastChannel('process-management.session')
  } catch {
    // Some shared browsers disable cross-tab messaging.
  }
}
export function clearSession(client: QueryClient) {
  clearPreferenceSaves(client)
  // Keep the session observer attached while removing the previous user's data.
  void client.cancelQueries({ queryKey: ['session'] })
  client.removeQueries({
    predicate: (query) => query.queryKey[0] !== 'session',
  })
  client.getMutationCache().clear()
  client.setQueryData(['session'], { authenticated: false, user: null })
}

export function useSignOut() {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => {
      clearSession(client)
      const channel = openSessionChannel()
      channel?.postMessage('signed-out')
      channel?.close()
    },
    retry: false,
  })
}
