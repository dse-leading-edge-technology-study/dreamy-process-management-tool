import { useMemo, useState, type ReactNode } from 'react'
import { usePreferences, useSavePreferences } from '../shared/api'
import {
  ColumnWidthsContext,
  type ColumnWidths,
  type ColumnWidthStore,
} from '../shared/ui/columnWidthsContext'

// Saves column widths per user (preferences) and per table.
export function PreferenceColumnWidthsProvider({
  children,
}: {
  children: ReactNode
}) {
  const preferences = usePreferences()
  const { mutate } = useSavePreferences()
  const [changed, setChanged] = useState<
    Record<string, ColumnWidths | undefined>
  >({})
  const saved = preferences.data?.tableColumnWidths
  const store = useMemo<ColumnWidthStore>(
    () => ({
      get: (tableId) =>
        tableId in changed ? changed[tableId] : saved?.[tableId],
      set: (tableId, widths) => {
        setChanged((current) => ({ ...current, [tableId]: widths }))
        if (!preferences.data) return
        const next: Record<string, ColumnWidths> = {}
        for (const [id, value] of Object.entries({
          ...saved,
          ...changed,
          [tableId]: widths,
        }))
          if (value && Object.keys(value).length) next[id] = value
        mutate({ ...preferences.data, tableColumnWidths: next })
      },
    }),
    [changed, saved, preferences.data, mutate],
  )
  return (
    <ColumnWidthsContext.Provider value={store}>
      {children}
    </ColumnWidthsContext.Provider>
  )
}
