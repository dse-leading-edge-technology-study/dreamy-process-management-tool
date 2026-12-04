import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  ApiError,
  isSavingPreferences,
  savePreferencesInQueue,
  useApi,
  usePreferences,
  useSession,
  type Preferences,
} from '../shared/api'
import {
  ColumnWidthsContext,
  type ColumnWidths,
  type ColumnWidthStore,
} from '../shared/ui/columnWidthsContext'

type Pending = Map<string, ColumnWidths | undefined>
const preferencesKey = ['preferences']
const saveDelayMs = 400

function applyWidths(
  saved: Preferences['tableColumnWidths'],
  pending: Pending,
): Record<string, ColumnWidths> {
  const next: Record<string, ColumnWidths> = {}
  for (const [id, widths] of Object.entries(saved ?? {}))
    // Widths saved under the old generated keys are no longer read.
    if (!id.startsWith('columns:')) next[id] = widths
  for (const [id, widths] of pending) {
    if (widths && Object.keys(widths).length) next[id] = widths
    else delete next[id]
  }
  return next
}

// Saves column widths per user (preferences) and per table. Changes are shown
// at once through the preferences cache, then saved one request at a time
// with the latest preferences version.
export function PreferenceColumnWidthsProvider({
  children,
}: {
  children: ReactNode
}) {
  const api = useApi()
  const client = useQueryClient()
  // Sign-in and sign-out clear the cache, which detaches the observers below;
  // re-rendering attaches them to the next user's queries.
  const [, reattach] = useReducer((count: number) => count + 1, 0)
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        const key = event.query.queryKey[0]
        if (
          event.type === 'removed' &&
          (key === 'session' || key === 'preferences')
        )
          reattach()
      }),
    [client],
  )
  const preferences = usePreferences()
  const session = useSession()
  const user = session.data?.user?.id ?? ''
  // Tables whose latest widths could not be saved, for the current user.
  const [failed, setFailed] = useState<{
    user: string
    tables: ReadonlySet<string>
  } | null>(null)
  const state = useRef({
    user,
    // Changes whenever unsaved widths are dropped for a user change.
    generation: 0,
    pending: new Map() as Pending,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    saving: false,
  })
  useEffect(() => {
    const current = state.current
    if (current.user === user) return
    const previous = current.user
    current.user = user
    // Widths changed before the session loaded belong to the first user.
    if (!previous) return
    // Sign-in and sign-out clear the preferences cache; drop the previous
    // user's unsaved widths as well.
    current.generation++
    current.pending = new Map()
    current.saving = false
    clearTimeout(current.timer)
    current.timer = undefined
  }, [user])
  useEffect(() => {
    const current = state.current
    return () => {
      // Requests still in flight are ignored once the provider is gone.
      current.generation++
      current.saving = false
      clearTimeout(current.timer)
      current.timer = undefined
    }
  }, [])
  const store = useMemo<ColumnWidthStore>(() => {
    const show = () =>
      client.setQueryData<Preferences>(preferencesKey, (data) =>
        data
          ? {
              ...data,
              tableColumnWidths: applyWidths(
                data.tableColumnWidths,
                state.current.pending,
              ),
            }
          : data,
      )
    const save = async () => {
      const current = state.current
      current.timer = undefined
      if (current.saving || !current.pending.size) return
      // Another preference save sends the same version; wait for it to finish.
      if (isSavingPreferences(client)) {
        schedule()
        return
      }
      const owner = current.generation
      const pending = current.pending
      current.saving = true
      let saved = false
      let sent: Pending = new Map()
      try {
        for (let attempt = 0; ; attempt++) {
          const latest =
            attempt === 0
              ? client.getQueryData<Preferences>(preferencesKey)
              : undefined
          const base: Preferences =
            latest ??
            (await client.fetchQuery<Preferences>({
              queryKey: preferencesKey,
              queryFn: ({ signal }) => api.getPreferences(signal),
              staleTime: 0,
            }))
          if (current.generation !== owner) return
          sent = new Map(pending)
          try {
            await savePreferencesInQueue(
              client,
              () =>
                api.savePreferences({
                  ...base,
                  tableColumnWidths: applyWidths(base.tableColumnWidths, sent),
                }),
              // Runs before the save counts as finished, so a save waiting in
              // the queue is built from the new version.
              (result) => {
                if (current.generation !== owner) return
                for (const [id, widths] of sent)
                  if (pending.get(id) === widths) pending.delete(id)
                client.setQueryData<Preferences>(preferencesKey, {
                  ...result,
                  tableColumnWidths: applyWidths(
                    result.tableColumnWidths,
                    pending,
                  ),
                })
              },
            )
            if (current.generation !== owner) return
            saved = true
            break
          } catch (error) {
            // Another tab or screen saved first: retry once on top of it.
            if (
              attempt === 0 &&
              error instanceof ApiError &&
              error.problem.status === 412
            )
              continue
            throw error
          }
        }
        if (current.generation !== owner) return
        setFailed((previous) => {
          if (!previous) return previous
          const tables = new Set(previous.tables)
          for (const id of sent.keys()) tables.delete(id)
          return tables.size ? { ...previous, tables } : null
        })
      } catch {
        if (current.generation === owner) {
          const user = current.user
          setFailed((previous) => ({
            user,
            tables: new Set([
              ...(previous?.user === user ? previous.tables : []),
              ...sent.keys(),
              ...pending.keys(),
            ]),
          }))
        }
      } finally {
        if (current.generation === owner) {
          current.saving = false
          if (saved && pending.size) schedule()
        }
      }
    }
    const schedule = () => {
      const current = state.current
      clearTimeout(current.timer)
      current.timer = setTimeout(() => void save(), saveDelayMs)
    }
    return {
      get: (tableId) => preferences.data?.tableColumnWidths?.[tableId],
      set: (tableId, widths) => {
        state.current.pending.set(tableId, widths)
        show()
        schedule()
      },
      failed: (tableId) => failed?.user === user && failed.tables.has(tableId),
      retry: () => {
        setFailed(null)
        void save()
      },
    }
  }, [api, client, preferences.data, failed, user])
  return (
    <ColumnWidthsContext.Provider value={store}>
      {children}
    </ColumnWidthsContext.Provider>
  )
}
