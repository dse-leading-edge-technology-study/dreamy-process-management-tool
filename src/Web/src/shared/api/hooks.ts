import { useContext, useEffect, useReducer, useRef } from 'react'
import {
  type InvalidateQueryFilters,
  type QueryClient,
  MutationObserver,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type {
  CreateInput,
  ListFilters,
  Preferences,
  ResourceMap,
  ResourceName,
  Terminology,
  UpdateInput,
  WorkspaceApi,
} from './types'
import { ApiContext } from './context'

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
) {
  const api = useApi()
  return useQuery({
    queryKey: ['workspace', resource, 'all-pages', filters ?? {}],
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
  return useMutation({
    mutationKey: savePreferencesKey,
    mutationFn: (input: Preferences) => api.savePreferences(input),
    onSuccess: (preferences) =>
      client.setQueryData(['preferences'], preferences),
    retry: false,
  })
}
/**
 * Runs a preference save that bypasses `useSavePreferences` (such as the
 * debounced column width save) as part of the same one-at-a-time queue.
 */
export function savePreferencesInQueue(
  client: QueryClient,
  save: () => Promise<Preferences>,
) {
  return new MutationObserver<Preferences, unknown, void>(client, {
    mutationKey: savePreferencesKey,
    mutationFn: save,
    retry: false,
  }).mutate()
}
export function isSavingPreferences(client: QueryClient) {
  return client.isMutating({ mutationKey: savePreferencesKey }) > 0
}
/**
 * Every preference save sends the same version, so a save started while another
 * is in flight fails with 412. `saving` disables the controls, and `run` starts
 * a save with the latest preferences once no other save is running (only the
 * last queued save is kept, as it reflects the latest choice).
 */
export function usePreferencesSaving() {
  const client = useQueryClient()
  const saving = useIsMutating({ mutationKey: savePreferencesKey }) > 0
  // Re-render (and flush the queue) once the preferences have loaded.
  usePreferences()
  const queued = useRef<(preferences: Preferences) => void>(undefined)
  const latest = () =>
    isSavingPreferences(client)
      ? undefined
      : client.getQueryData<Preferences>(['preferences'])
  const flush = () => {
    const action = queued.current
    const preferences = latest()
    if (!action || !preferences) return
    queued.current = undefined
    action(preferences)
  }
  useEffect(flush)
  return {
    saving,
    run: (action: (preferences: Preferences) => void) => {
      queued.current = action
      flush()
    },
  }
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
      client.clear()
      client.setQueryData(['session'], session)
    },
    retry: false,
  })
}
export function useSignOut() {
  const api = useApi(),
    client = useQueryClient()
  return useMutation({
    mutationFn: () => api.signOut(),
    onSuccess: () => {
      client.clear()
      client.setQueryData(['session'], { authenticated: false, user: null })
    },
    retry: false,
  })
}
