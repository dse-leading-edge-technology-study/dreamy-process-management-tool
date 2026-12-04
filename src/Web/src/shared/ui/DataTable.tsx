import {
  type MouseEvent,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from '../i18n'
import styles from './ui.module.css'
export type RowId = string | number
export type ColumnKind =
  'code' | 'name' | 'date' | 'number' | 'status' | 'actions'
export interface Column<T> {
  key: string
  label: ReactNode
  kind?: ColumnKind
  render?: (item: T) => ReactNode
  sortable?: boolean
  sortValue?: (item: T) => string | number | null | undefined
  // Fixed width, or the minimum width when `grow` is set.
  width?: CSSProperties['width']
  // Give this column the space left over by the other columns.
  grow?: boolean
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
  // Let the table use its parent's remaining height instead of a fixed-height area.
  fill?: boolean
  scrollLeft?: number
  scrollTop?: number
  rowHeight?: number
  onScrollChange?: (position: { scrollLeft: number; scrollTop: number }) => void
}

function cellStyle<T>(column: Column<T>): CSSProperties {
  return {
    width: column.grow ? undefined : column.width,
    minWidth: column.width,
    whiteSpace: column.whiteSpace,
  }
}

function isClipped(element: HTMLElement) {
  return (
    element.scrollWidth > element.clientWidth ||
    element.scrollHeight > element.clientHeight
  )
}

function hasFocusableContent(cell: HTMLElement) {
  const selector =
    'a[href], area[href], button, input, select, textarea, [tabindex], [contenteditable="true"]'
  return [...cell.querySelectorAll<HTMLElement>(selector)].some(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== 'hidden',
  )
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
  const tooltipRef = useRef<HTMLDivElement>(null)
  const tooltipId = useId()
  const [tooltip, setTooltip] = useState<{
    rowId: RowId
    key: string
    text: string
    left: number
    top: number
    above: boolean
    target: HTMLElement
  } | null>(null)
  function showTooltip(target: HTMLElement, rowId: RowId, key: string) {
    if (!isClipped(target)) return
    const rect = target.getBoundingClientRect()
    const above = rect.bottom + 120 > window.innerHeight
    setTooltip({
      rowId,
      key,
      text: target.textContent?.trim() ?? '',
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 328)),
      top: above ? rect.top + 1 : rect.bottom - 1,
      above,
      target,
    })
  }
  useEffect(() => {
    if (!tooltip) return
    const hide = () => setTooltip(null)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [tooltip])
  useEffect(() => {
    const element = container.current
    if (!element) return
    if (scrollLeft !== undefined && element.scrollLeft !== scrollLeft)
      element.scrollLeft = scrollLeft
    if (scrollTop !== undefined && element.scrollTop !== scrollTop)
      element.scrollTop = scrollTop
  }, [scrollLeft, scrollTop])
  useEffect(() => {
    const table = container.current?.querySelector('table')
    if (!table) return
    const observed = new Set<HTMLTableCellElement>()
    let frame: number | undefined
    const refresh = () => {
      frame = undefined
      const cells = new Set(
        table.querySelectorAll<HTMLTableCellElement>(
          'tbody td[data-kind="code"]',
        ),
      )
      for (const cell of observed) {
        if (!cells.has(cell)) {
          resize.unobserve(cell)
          observed.delete(cell)
        }
      }
      for (const cell of cells) {
        if (!observed.has(cell)) {
          resize.observe(cell)
          observed.add(cell)
        }
        const needsTabStop = isClipped(cell) && !hasFocusableContent(cell)
        if (needsTabStop && cell.getAttribute('tabindex') !== '0')
          cell.setAttribute('tabindex', '0')
        else if (!needsTabStop && cell.hasAttribute('tabindex'))
          cell.removeAttribute('tabindex')
      }
    }
    const schedule = () => {
      if (frame === undefined) frame = requestAnimationFrame(refresh)
    }
    const resize = new ResizeObserver(schedule)
    const mutation = new MutationObserver(schedule)
    mutation.observe(table, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        'tabindex',
        'disabled',
        'hidden',
        'inert',
        'aria-hidden',
        'href',
        'style',
        'class',
        'contenteditable',
      ],
    })
    document.fonts?.addEventListener('loadingdone', schedule)
    refresh()
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
      document.fonts?.removeEventListener('loadingdone', schedule)
    }
  }, [])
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
              <th scope="col" data-kind="selection">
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
                data-kind={item.kind}
                data-grow={item.grow || undefined}
                className={item.sortable ? styles.sortHeader : undefined}
                style={cellStyle(item)}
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
                  <td data-kind="selection">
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
                  <td
                    key={item.key}
                    data-kind={item.kind}
                    data-grow={item.grow || undefined}
                    aria-describedby={
                      tooltip?.rowId === id && tooltip.key === item.key
                        ? tooltipId
                        : undefined
                    }
                    onMouseEnter={
                      item.kind === 'code'
                        ? (event) =>
                            showTooltip(event.currentTarget, id, item.key)
                        : undefined
                    }
                    onMouseLeave={
                      item.kind === 'code'
                        ? (event) => {
                            if (
                              !(
                                event.relatedTarget instanceof Node &&
                                tooltipRef.current?.contains(
                                  event.relatedTarget,
                                )
                              ) &&
                              !event.currentTarget.contains(
                                document.activeElement,
                              )
                            )
                              setTooltip(null)
                          }
                        : undefined
                    }
                    onFocus={
                      item.kind === 'code'
                        ? (event) =>
                            showTooltip(event.currentTarget, id, item.key)
                        : undefined
                    }
                    onBlur={
                      item.kind === 'code'
                        ? (event) => {
                            if (
                              !event.currentTarget.contains(
                                event.relatedTarget,
                              ) &&
                              !event.currentTarget.matches(':hover')
                            )
                              setTooltip(null)
                          }
                        : undefined
                    }
                    onKeyDown={
                      item.kind === 'code'
                        ? (event) => {
                            if (event.key === 'Escape' && tooltip) {
                              event.stopPropagation()
                              setTooltip(null)
                            }
                          }
                        : undefined
                    }
                    style={cellStyle(item)}
                  >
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
      {tooltip &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            className={styles.codeTooltip}
            style={{
              left: tooltip.left,
              top: tooltip.top,
              transform: tooltip.above ? 'translateY(-100%)' : undefined,
            }}
            onMouseLeave={() => {
              if (!tooltip.target.contains(document.activeElement))
                setTooltip(null)
            }}
          >
            {tooltip.text}
          </div>,
          document.body,
        )}
    </div>
  )
}
