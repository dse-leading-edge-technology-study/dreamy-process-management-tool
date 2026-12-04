import { createContext } from 'react'

export type ColumnWidths = Record<string, number>
export interface ColumnWidthStore {
  get: (tableId: string) => ColumnWidths | undefined
  // `undefined` restores the initial widths.
  set: (tableId: string, widths: ColumnWidths | undefined) => void
}

// Without a provider, each table keeps changed widths only while it is shown.
export const ColumnWidthsContext = createContext<ColumnWidthStore | null>(null)
