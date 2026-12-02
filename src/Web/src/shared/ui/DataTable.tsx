import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useTranslation } from '../i18n'
import styles from './ui.module.css'
export type RowId = string | number
export interface Column<T> {
  key: string
  label: ReactNode
  render?: (item: T) => ReactNode
  sortable?: boolean
  sortValue?: (item: T) => string | number | null | undefined
  width?: CSSProperties['width']
}
export interface DataTableProps<T> {
  columns: readonly Column<T>[]
  rows: readonly T[]
  rowKey: (item: T) => RowId
  rowLabel?: (item: T) => string
  onRowClick?: (item: T) => void
  selectedIds?: readonly RowId[]
  onSelectionChange?: (ids: RowId[]) => void
  caption?: string
  stickyHeader?: boolean
  // Let the table use the page's remaining height instead of an inner scroll area.
  fill?: boolean
  scrollLeft?: number
  scrollTop?: number
  rowHeight?: number
  onScrollChange?: (position: { scrollLeft: number; scrollTop: number }) => void
}
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowLabel,
  onRowClick,
  selectedIds = [],
  onSelectionChange,
  caption,
  stickyHeader = true,
  fill = false,
  scrollLeft,
  scrollTop,
  onScrollChange,
  rowHeight = 40,
}: DataTableProps<T>) {
  const { t } = useTranslation('common')
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = container.current
    if (!element) return
    if (scrollLeft !== undefined && element.scrollLeft !== scrollLeft)
      element.scrollLeft = scrollLeft
    if (scrollTop !== undefined && element.scrollTop !== scrollTop)
      element.scrollTop = scrollTop
  }, [scrollLeft, scrollTop])
  const [sort, setSort] = useState<{
    key: string
    direction: 'ascending' | 'descending'
  } | null>(null)
  const column = columns.find((item) => item.key === sort?.key)
  const sorted =
    sort && column
      ? [...rows].sort((a, b) => {
          const av = column.sortValue
            ? column.sortValue(a)
            : (a as Record<string, unknown>)[column.key]
          const bv = column.sortValue
            ? column.sortValue(b)
            : (b as Record<string, unknown>)[column.key]
          const order =
            typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av ?? '').localeCompare(String(bv ?? ''), undefined, {
                  numeric: true,
                })
          return sort.direction === 'ascending' ? order : -order
        })
      : rows
  const selected = new Set(selectedIds)
  const allSelected =
    rows.length > 0 && rows.every((item) => selected.has(rowKey(item)))
  return (
    <div
      ref={container}
      className={`${styles.tableScroll} ${fill ? styles.tableFill : ''}`}
      onScroll={(event) =>
        onScrollChange?.({
          scrollLeft: event.currentTarget.scrollLeft,
          scrollTop: event.currentTarget.scrollTop,
        })
      }
    >
      <table
        className={styles.table}
        data-sticky={stickyHeader}
        style={{ '--row-height': `${rowHeight}px` } as CSSProperties}
      >
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {onSelectionChange && (
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label={t('selectAll')}
                  checked={allSelected}
                  ref={(element) => {
                    if (element)
                      element.indeterminate =
                        !allSelected &&
                        rows.some((item) => selected.has(rowKey(item)))
                  }}
                  onChange={() => {
                    const next = new Set(selected)
                    rows.forEach((item) => {
                      if (allSelected) next.delete(rowKey(item))
                      else next.add(rowKey(item))
                    })
                    onSelectionChange([...next])
                  }}
                />
              </th>
            )}
            {columns.map((item) => (
              <th
                key={item.key}
                scope="col"
                style={{ width: item.width }}
                aria-sort={
                  sort?.key === item.key
                    ? sort.direction
                    : item.sortable
                      ? 'none'
                      : undefined
                }
              >
                {item.sortable ? (
                  <button
                    className={styles.sortButton}
                    onClick={() =>
                      setSort({
                        key: item.key,
                        direction:
                          sort?.key === item.key &&
                          sort.direction === 'ascending'
                            ? 'descending'
                            : 'ascending',
                      })
                    }
                  >
                    {item.label}
                    <span aria-hidden="true">
                      {sort?.key === item.key
                        ? sort.direction === 'ascending'
                          ? ' ↑'
                          : ' ↓'
                        : ' ↕'}
                    </span>
                  </button>
                ) : (
                  item.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const id = rowKey(row)
            return (
              <tr key={id} data-selected={selected.has(id)}>
                {onSelectionChange && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={t('selectRow', {
                        label: rowLabel?.(row) ?? String(id),
                      })}
                      checked={selected.has(id)}
                      onChange={() => {
                        const next = new Set(selected)
                        if (next.has(id)) next.delete(id)
                        else next.add(id)
                        onSelectionChange([...next])
                      }}
                    />
                  </td>
                )}
                {columns.map((item, index) => (
                  <td key={item.key}>
                    {onRowClick && index === 0 ? (
                      <button
                        className={styles.rowLink}
                        onClick={() => onRowClick(row)}
                      >
                        {item.render
                          ? item.render(row)
                          : String(
                              (row as Record<string, unknown>)[item.key] ?? '',
                            )}
                      </button>
                    ) : item.render ? (
                      item.render(row)
                    ) : (
                      String((row as Record<string, unknown>)[item.key] ?? '')
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && (
        <div className={styles.tableEmpty} role="status">
          {t('empty')}
        </div>
      )}
    </div>
  )
}
