import type { Column } from './DataTable'

export interface TableSort {
  key: string
  direction: 'ascending' | 'descending'
}

export function sortTableRows<T>(
  rows: readonly T[],
  columns: readonly Column<T>[],
  sort?: TableSort,
): readonly T[] {
  if (!sort) return rows
  const column = columns.find((item) => item.key === sort.key)
  if (!column) return rows
  const value =
    column.sortValue ??
    ((row: T) => (row as Record<string, unknown>)[column.key])
  const collator = new Intl.Collator(undefined, { numeric: true })
  return [...rows].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    const order =
      typeof left === 'number' && typeof right === 'number'
        ? left - right
        : collator.compare(String(left ?? ''), String(right ?? ''))
    return sort.direction === 'ascending' ? order : -order
  })
}
