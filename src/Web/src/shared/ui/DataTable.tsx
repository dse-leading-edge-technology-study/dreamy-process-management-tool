import {
  type MouseEvent,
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
  whiteSpace?: CSSProperties['whiteSpace']
}
export interface DataTableProps<T> {
  columns: readonly Column<T>[]
  rows: readonly T[]
  rowKey: (item: T) => RowId
  rowLabel?: (item: T) => string
  onRowClick?: (item: T) => void
  onRowActivate?: (item: T, event: MouseEvent<HTMLTableRowElement>) => void
  onRowDoubleClick?: (item: T) => void
  onRowContextMenu?: (item: T) => void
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
  onRowActivate,
  onRowDoubleClick,
  onRowContextMenu,
  selectedIds = [],
  onSelectionChange,
  caption,
  stickyHeader = true,
  fill = false,
  scrollLeft,
  scrollTop,
  onScrollChange,
  rowHeight,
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
  // In fill mode the app's main scrolls vertically, so a CSS sticky header
  // (bound to this horizontal scroller) cannot follow it; offset it instead.
  useEffect(() => {
    const element = container.current
    if (!fill || !element || !stickyHeader) return
    const table = element.querySelector('table')
    let parent = element.parentElement
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY))
      parent = parent.parentElement
    if (!table || !parent) return
    const scroller = parent
    const update = () => {
      const pinned = scroller.firstElementChild
      const line =
        pinned && getComputedStyle(pinned).position === 'sticky'
          ? pinned.getBoundingClientRect().bottom
          : scroller.getBoundingClientRect().top
      const head = table.tHead?.getBoundingClientRect()
      if (!head) return
      const max = Math.max(
        0,
        table.getBoundingClientRect().bottom - head.bottom - head.height,
      )
      const top = head.top
      const offset = Math.min(max, Math.max(0, line - top))
      table.style.setProperty('--sticky-offset', `${offset}px`)
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      scroller.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [fill, stickyHeader, rows.length])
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
        style={
          rowHeight === undefined
            ? undefined
            : ({ '--row-height': `${rowHeight}px` } as CSSProperties)
        }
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
                className={item.sortable ? styles.sortHeader : undefined}
                style={{ width: item.width, whiteSpace: item.whiteSpace }}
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
                    {sort?.key === item.key && (
                      <span aria-hidden="true">
                        {sort.direction === 'ascending' ? ' ▲' : ' ▼'}
                      </span>
                    )}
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
              <tr
                key={id}
                data-selected={selected.has(id)}
                onClick={(event) => {
                  if (
                    !(event.target as HTMLElement).closest(
                      'button, a, input, select, textarea',
                    )
                  )
                    onRowActivate?.(row, event)
                }}
                onDoubleClick={(event) => {
                  if (
                    event.target instanceof Element &&
                    !event.target.closest('button, a, input, select, textarea')
                  )
                    onRowDoubleClick?.(row)
                }}
                onContextMenu={(event) => {
                  if (!onRowContextMenu) return
                  event.preventDefault()
                  onRowContextMenu(row)
                }}
                onKeyDown={(event) => {
                  if (
                    onRowContextMenu &&
                    (event.key === 'ContextMenu' ||
                      (event.shiftKey && event.key === 'F10'))
                  ) {
                    event.preventDefault()
                    onRowContextMenu(row)
                  }
                }}
              >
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
                  <td key={item.key} style={{ whiteSpace: item.whiteSpace }}>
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
