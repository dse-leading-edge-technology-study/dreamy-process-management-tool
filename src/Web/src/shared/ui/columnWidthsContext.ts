import { createContext, useContext, useState } from 'react'
import type { ColumnKind } from './DataTable'

export type ColumnWidths = Record<string, number>
export interface ColumnWidthStore {
  get: (tableId: string) => ColumnWidths | undefined
  // `undefined` restores the initial widths.
  set: (tableId: string, widths: ColumnWidths | undefined) => void
  // True while the table's latest widths could not be saved.
  failed?: (tableId: string) => boolean
  retry?: () => void
}

// Without a provider, each table keeps changed widths only while it is shown.
export const ColumnWidthsContext = createContext<ColumnWidthStore | null>(null)

export const minColumnWidth = 40
export const maxColumnWidth = 1600

export function clampColumnWidth(
  value: number,
  min = minColumnWidth,
  max = maxColumnWidth,
) {
  return Math.round(Math.max(min, Math.min(max, value)))
}

// Narrowest widths that still show a few characters next to the resize handle
// (and the sort button, when present).
const kindMinWidths: Record<ColumnKind, number> = {
  code: 72,
  name: 120,
  date: 88,
  number: 64,
  status: 80,
  actions: 0,
}

export function columnMinWidth(column: {
  kind?: ColumnKind
  sortable?: boolean
  minWidth?: number
}) {
  const base = column.kind ? kindMinWidths[column.kind] : 64
  return Math.max(base, column.minWidth ?? 0, column.sortable ? 72 : 0)
}

// Saved widths for one table, from the user's preferences when available.
export function useColumnWidths(tableId: string) {
  const store = useContext(ColumnWidthsContext)
  const [own, setOwn] = useState<ColumnWidths>({})
  const widths: Readonly<ColumnWidths> =
    (store ? store.get(tableId) : own) ?? {}
  const save = (next: ColumnWidths) => {
    if (store) store.set(tableId, Object.keys(next).length ? next : undefined)
    else setOwn(next)
  }
  return {
    widths,
    save,
    store,
    failed: store?.failed?.(tableId) ?? false,
  }
}
