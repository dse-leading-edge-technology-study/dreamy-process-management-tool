import {
  type MouseEvent,
  useEffect,
  useId,
  useImperativeHandle,
  type Ref,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from '../i18n'
import { Button } from './Button'
import { revealInline } from './revealInline'
import { ColumnResizer } from './ColumnResizer'
import {
  clampColumnWidth,
  maxColumnWidth,
  useColumnWidths,
  columnMinWidth,
  type ColumnWidths,
} from './columnWidthsContext'
import styles from './ui.module.css'
export type RowId = string | number
export type ColumnKind =
  'code' | 'name' | 'date' | 'number' | 'status' | 'actions'
export interface Column<T> {
  key: string
  label: ReactNode
  kind?: ColumnKind
  prefix?: (item: T) => ReactNode
  render?: (item: T) => ReactNode
  sortable?: boolean
  sortValue?: (item: T) => string | number | null | undefined
  // Fixed width, or the minimum width when `grow` is set.
  width?: CSSProperties['width']
  minWidth?: number
  // Give this column the space left over by the other columns.
  grow?: boolean
  whiteSpace?: CSSProperties['whiteSpace']
  // Keep this column visible while scrolling sideways. The first column is
  // pinned when space permits; later pinned columns must follow it without gaps.
  pinned?: boolean
}
export interface TableView<T> {
  columns: readonly Column<T>[]
  rows: readonly T[]
  order: (items: readonly T[]) => readonly T[]
}
export interface DataTableProps<T> {
  /** Expose the current order and columns to the owner without reading the DOM. */
  viewRef?: Ref<TableView<T>>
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
  captionVisuallyHidden?: boolean
  stickyHeader?: boolean
  // Let the table use its parent's remaining height instead of a fixed-height area.
  fill?: boolean
  scrollLeft?: number
  scrollTop?: number
  rowHeight?: number
  onScrollChange?: (position: { scrollLeft: number; scrollTop: number }) => void
  // Unique key per screen and table for saving the widths the user changes.
  tableId: string
  // Controlled widths (px) for screens that also edit them elsewhere.
  columnWidths?: Readonly<ColumnWidths>
  onColumnWidthsChange?: (widths: ColumnWidths) => void
}

const selectionWidth = 40
const fallbackColumnWidth = 120
// The actions column always fits its buttons, so it is not resizable.
function isResizable<T>(column: Column<T>) {
  return column.kind !== 'actions'
}

function pixels(value: CSSProperties['width']) {
  if (typeof value === 'number') return value
  return typeof value === 'string' && /^\d+(\.\d+)?px$/.test(value)
    ? Number.parseFloat(value)
    : undefined
}

// Columns that take the space left over by the other columns (#45).
function isFlexible<T>(column: Column<T>) {
  return Boolean(column.grow) || (column.kind === 'name' && !column.width)
}

function flexibleMinWidth<T>(column: Column<T>) {
  return Math.max(
    column.minWidth ?? 0,
    pixels(column.width) ?? (column.kind === 'name' ? 200 : 120),
  )
}

function cellStyle<T>(
  column: Column<T>,
  width: number | undefined,
  fixed: boolean,
  left: number | undefined,
): CSSProperties {
  if (fixed) return { whiteSpace: column.whiteSpace, left }
  return {
    width: width ?? (column.grow ? undefined : column.width),
    minWidth: width ?? column.minWidth ?? column.width,
    whiteSpace: column.whiteSpace,
    left,
  }
}

function isClipped(element: HTMLElement) {
  return (
    element.scrollWidth > element.clientWidth ||
    element.scrollHeight > element.clientHeight
  )
}

function clippedContent(cell: HTMLElement) {
  const clipped = [cell, ...cell.querySelectorAll<HTMLElement>('*')].filter(
    (element) => isClipped(element) && element.textContent?.trim(),
  )
  return clipped.at(-1)
}

function hasOverflowTooltip<T>(column: Column<T>) {
  return column.kind === 'code' || column.kind === 'name' || column.grow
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

function tooltipPlacement(target: HTMLElement): CSSProperties {
  const rect = target.getBoundingClientRect()
  const above = rect.top > window.innerHeight - rect.bottom
  const available = above ? rect.top : window.innerHeight - rect.bottom
  return {
    left: Math.max(8, Math.min(rect.left, window.innerWidth - 328)),
    ...(above
      ? { bottom: window.innerHeight - rect.top - 1 }
      : { top: rect.bottom - 1 }),
    maxHeight: `min(60dvh, ${Math.max(0, available - 8)}px)`,
  }
}

export function DataTable<T>({
  viewRef,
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
  captionVisuallyHidden = false,
  stickyHeader = true,
  fill = false,
  scrollLeft,
  scrollTop,
  onScrollChange,
  rowHeight,
  tableId,
  columnWidths,
  onColumnWidthsChange,
}: DataTableProps<T>) {
  const { t } = useTranslation('common')
  const container = useRef<HTMLDivElement>(null)
  const headers = useRef(new Map<string, HTMLTableCellElement>())
  const columnKeys = columns.map((item) => item.key).join('|')
  const stored = useColumnWidths(tableId)
  const store = stored.store
  const savedWidths: Readonly<ColumnWidths> = columnWidths ?? stored.widths
  const [draft, setDraft] = useState<{ key: string; width: number } | null>(
    null,
  )
  const widths: ColumnWidths = {}
  for (const item of columns) {
    const width = draft?.key === item.key ? draft.width : savedWidths[item.key]
    if (width !== undefined && isResizable(item))
      widths[item.key] = clampColumnWidth(
        width,
        columnMinWidth(item),
        maxColumnWidth,
      )
  }
  const customized = columns.some((item) => widths[item.key] !== undefined)
  // Widths of the columns the user has not changed, measured before the table
  // switches to fixed column widths.
  const [natural, setNatural] = useState<ColumnWidths>({})
  const [viewportWidth, setViewportWidth] = useState(0)
  const [rendered, setRendered] = useState<ColumnWidths>({})
  const needsMeasure =
    customized &&
    columns.some(
      (item) =>
        !isFlexible(item) &&
        widths[item.key] === undefined &&
        natural[item.key] === undefined,
    )
  const fixedLayout = customized && !needsMeasure
  useLayoutEffect(() => {
    if (!needsMeasure) return
    const next: ColumnWidths = {}
    for (const item of columns) {
      const width = headers.current.get(item.key)?.getBoundingClientRect().width
      next[item.key] = Math.round(
        width || pixels(item.width) || fallbackColumnWidth,
      )
    }
    // Layout must be read from the DOM before the fixed widths are painted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNatural((current) => ({ ...current, ...next }))
  }, [needsMeasure, columns])
  // With fixed widths, widen the actions column whenever its buttons no longer
  // fit, for example after rows load.
  useLayoutEffect(() => {
    if (!fixedLayout) return
    const next: ColumnWidths = {}
    for (const item of columns) {
      if (isResizable(item)) continue
      const header = headers.current.get(item.key)
      const table = header?.closest('table')
      if (!header || !table) continue
      let width = header.scrollWidth
      for (const row of table.tBodies[0]?.rows ?? [])
        width = Math.max(width, row.cells[header.cellIndex]?.scrollWidth ?? 0)
      if (width > (natural[item.key] ?? 0)) next[item.key] = Math.ceil(width)
    }
    if (Object.keys(next).length)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNatural((current) => ({ ...current, ...next }))
  }, [fixedLayout, columns, natural, rows])
  useEffect(() => {
    let frame: number | undefined
    const update = () => {
      frame = undefined
      setViewportWidth(container.current?.clientWidth ?? 0)
      const next: ColumnWidths = {}
      for (const [key, header] of headers.current) {
        const width = Math.round(header.getBoundingClientRect().width)
        if (width > 0) next[key] = width
      }
      setRendered((current) =>
        Object.keys(next).length === Object.keys(current).length &&
        Object.entries(next).every(([key, value]) => current[key] === value)
          ? current
          : next,
      )
    }
    const observer = new ResizeObserver(() => {
      if (frame === undefined) frame = requestAnimationFrame(update)
    })
    if (container.current) observer.observe(container.current)
    for (const header of headers.current.values()) observer.observe(header)
    update()
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [columnKeys])
  function currentWidth(item: Column<T>) {
    return (
      widths[item.key] ??
      rendered[item.key] ??
      natural[item.key] ??
      pixels(item.width) ??
      (isFlexible(item) ? flexibleMinWidth(item) : fallbackColumnWidth)
    )
  }
  function saveWidths(next: ColumnWidths) {
    if (columnWidths !== undefined) onColumnWidthsChange?.(next)
    else stored.save(next)
  }
  function changeWidth(key: string, width: number) {
    // Keep the other columns at their current widths so that loading rows
    // later does not change them.
    const current: ColumnWidths = {}
    for (const item of columns) {
      if (
        isFlexible(item) ||
        !isResizable(item) ||
        savedWidths[item.key] !== undefined
      )
        continue
      const measured = headers.current
        .get(item.key)
        ?.getBoundingClientRect().width
      if (measured) current[item.key] = Math.round(measured)
    }
    saveWidths({ ...current, ...savedWidths, [key]: width })
  }
  function resetWidth(key: string) {
    const next = { ...savedWidths }
    delete next[key]
    saveWidths(next)
  }
  function resetWidths() {
    const next = { ...savedWidths }
    for (const item of columns) delete next[item.key]
    saveWidths(next)
    requestAnimationFrame(() =>
      container.current
        ?.querySelector<HTMLElement>('[role="separator"]')
        ?.focus(),
    )
  }
  const hintId = useId()
  const headerId = useId()
  const pinnedOffsets = new Map<string, number>()
  // Leave at least one ordinary column's worth of space to scroll through.
  // Use the actual pane width: split views can be narrow even on a large screen.
  let pinnedLeft = onSelectionChange ? selectionWidth : 0
  const budget = (viewportWidth || Infinity) - fallbackColumnWidth
  const actions = columns.find((item) => item.kind === 'actions')
  const actionWidth = actions ? currentWidth(actions) : 0
  const pinActions = pinnedLeft + actionWidth <= budget
  const pinnedRight = pinActions ? actionWidth : 0
  for (const [index, item] of columns.entries()) {
    if (item.kind === 'actions' || (index > 0 && !item.pinned)) break
    const width = currentWidth(item)
    if (pinnedLeft + width + pinnedRight > budget) break
    pinnedOffsets.set(item.key, pinnedLeft)
    pinnedLeft += width
  }
  const columnWidth = (item: Column<T>) =>
    widths[item.key] ?? (isFlexible(item) ? undefined : natural[item.key])
  const tableWidth =
    (onSelectionChange ? selectionWidth : 0) +
    columns.reduce(
      (total, item) => total + (columnWidth(item) ?? flexibleMinWidth(item)),
      0,
    )
  const hasFlexibleColumn = columns.some(
    (item) => columnWidth(item) === undefined,
  )
  const tooltipRef = useRef<HTMLDivElement>(null)
  const tooltipId = useId()
  const [tooltip, setTooltip] = useState<{
    rowId: RowId
    key: string
    text: string
    position: CSSProperties
    target: HTMLElement
  } | null>(null)
  function showTooltip(target: HTMLElement, rowId: RowId, key: string) {
    const clipped = clippedContent(target)
    if (!clipped) return
    setTooltip({
      rowId,
      key,
      text: clipped.textContent?.trim() ?? '',
      position: tooltipPlacement(target),
      target,
    })
  }
  const tooltipTarget = tooltip?.target
  useEffect(() => {
    if (!tooltipTarget) return
    // Focus can scroll both a clipped cell and its table. Keep the text
    // anchored while the focused cell is in view, and let long tips scroll.
    const follow = (event: Event) => {
      if (event.target === tooltipRef.current) return
      const bounds = container.current?.getBoundingClientRect()
      const rect = tooltipTarget.getBoundingClientRect()
      if (
        !bounds ||
        !tooltipTarget.contains(document.activeElement) ||
        rect.right <= bounds.left ||
        rect.left >= bounds.right ||
        rect.bottom <= bounds.top ||
        rect.top >= bounds.bottom ||
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight
      ) {
        setTooltip(null)
        return
      }
      const position = tooltipPlacement(tooltipTarget)
      setTooltip((current) =>
        current?.target === tooltipTarget ? { ...current, position } : current,
      )
    }
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [tooltipTarget])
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
          'tbody td[data-kind="code"], tbody td[data-kind="name"], tbody td[data-grow="true"]',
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
        const needsTabStop =
          Boolean(clippedContent(cell)) && !hasFocusableContent(cell)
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
  const orderRows = (items: readonly T[]) =>
    sort && column
      ? [...items].sort((a, b) => {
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
      : items
  const sorted = orderRows(rows)
  useImperativeHandle(viewRef, () => ({
    columns,
    rows: sorted,
    order: orderRows,
  }))
  const selected = new Set(selectedIds)
  const allSelected =
    rows.length > 0 && rows.every((item) => selected.has(rowKey(item)))
  return (
    <>
      <div
        ref={container}
        style={{
          scrollPaddingLeft: pinnedLeft,
          scrollPaddingRight: pinnedRight,
        }}
        className={`${styles.tableScroll} ${fill ? styles.tableFill : ''}`}
        onFocusCapture={({ currentTarget, target }) => {
          if (
            !target.matches(':focus-visible') ||
            target.closest('[data-pinned="true"], [data-kind="selection"]') ||
            (pinActions && target.closest('[data-kind="actions"]'))
          )
            return
          const cell = target.closest<HTMLElement>('th, td')
          // A long link can be wider than the cell that clips it.
          const visibleTarget =
            cell && target.getBoundingClientRect().width > cell.clientWidth
              ? cell
              : target
          revealInline(currentTarget, visibleTarget, pinnedLeft, pinnedRight)
        }}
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
          data-scroll-actions={!pinActions || undefined}
          data-resized={fixedLayout || undefined}
          style={{
            ...(rowHeight === undefined
              ? undefined
              : ({ '--row-height': `${rowHeight}px` } as CSSProperties)),
            ...(fixedLayout
              ? {
                  tableLayout: 'fixed',
                  width: hasFlexibleColumn
                    ? `max(100%, ${tableWidth}px)`
                    : tableWidth,
                }
              : undefined),
          }}
        >
          {caption && (
            <caption
              className={
                captionVisuallyHidden ? styles.visuallyHiddenCaption : undefined
              }
            >
              {caption}
            </caption>
          )}
          {fixedLayout && (
            <colgroup>
              {onSelectionChange && <col style={{ width: selectionWidth }} />}
              {columns.map((item) => (
                <col key={item.key} style={{ width: columnWidth(item) }} />
              ))}
            </colgroup>
          )}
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
              {columns.map((item, index) => (
                <th
                  key={item.key}
                  ref={(element) => {
                    if (element) headers.current.set(item.key, element)
                    else headers.current.delete(item.key)
                  }}
                  scope="col"
                  data-kind={item.kind}
                  data-grow={item.grow || undefined}
                  data-pinned={pinnedOffsets.has(item.key) || undefined}
                  className={item.sortable ? styles.sortHeader : undefined}
                  style={cellStyle(
                    item,
                    widths[item.key],
                    fixedLayout,
                    pinnedOffsets.get(item.key),
                  )}
                  aria-sort={
                    sort?.key === item.key ? sort.direction : undefined
                  }
                  // The separator has its own name, so point the header at its
                  // label to keep the column name free of it.
                  aria-labelledby={
                    isResizable(item) ? `${headerId}-${index}` : undefined
                  }
                >
                  {item.sortable ? (
                    <button
                      id={`${headerId}-${index}`}
                      className={styles.sortButton}
                      style={{
                        textAlign: item.kind === 'number' ? 'right' : undefined,
                      }}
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
                  ) : isResizable(item) ? (
                    <span id={`${headerId}-${index}`}>{item.label}</span>
                  ) : (
                    item.label
                  )}
                  {isResizable(item) && (
                    <ColumnResizer
                      name={
                        typeof item.label === 'string' ? item.label : item.key
                      }
                      width={currentWidth(item)}
                      min={columnMinWidth(item)}
                      max={maxColumnWidth}
                      measure={() =>
                        headers.current.get(item.key)?.getBoundingClientRect()
                          .width || currentWidth(item)
                      }
                      describedBy={hintId}
                      onPreview={(width) =>
                        setDraft(
                          width === null ? null : { key: item.key, width },
                        )
                      }
                      onChange={(width) => changeWidth(item.key, width)}
                      onReset={() => resetWidth(item.key)}
                    />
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
                      !event.target.closest(
                        'button, a, input, select, textarea',
                      )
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
                        hasOverflowTooltip(item)
                          ? (event) =>
                              showTooltip(event.currentTarget, id, item.key)
                          : undefined
                      }
                      onMouseLeave={
                        hasOverflowTooltip(item)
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
                        hasOverflowTooltip(item)
                          ? (event) =>
                              showTooltip(event.currentTarget, id, item.key)
                          : undefined
                      }
                      onBlur={
                        hasOverflowTooltip(item)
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
                        hasOverflowTooltip(item)
                          ? (event) => {
                              if (event.key === 'Escape' && tooltip) {
                                event.stopPropagation()
                                setTooltip(null)
                              }
                            }
                          : undefined
                      }
                      data-pinned={pinnedOffsets.has(item.key) || undefined}
                      style={cellStyle(
                        item,
                        widths[item.key],
                        fixedLayout,
                        pinnedOffsets.get(item.key),
                      )}
                    >
                      {item.prefix?.(row)}
                      {onRowClick && index === 0 ? (
                        <button
                          className={styles.rowLink}
                          style={{
                            textAlign:
                              item.kind === 'number' ? 'right' : undefined,
                          }}
                          onClick={() => onRowClick(row)}
                        >
                          {item.render
                            ? item.render(row)
                            : String(
                                (row as Record<string, unknown>)[item.key] ??
                                  '',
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
              style={tooltip.position}
              onMouseLeave={() => {
                if (!tooltip.target.contains(document.activeElement))
                  setTooltip(null)
              }}
            >
              {tooltip.text}
            </div>,
            document.body,
          )}
        <span id={hintId} hidden>
          {t('columnWidthHint')}
        </span>
      </div>
      {(stored.failed ||
        columns.some((item) => savedWidths[item.key] !== undefined)) && (
        <div className={styles.tableTools}>
          {stored.failed && (
            <p role="alert">
              {t('columnWidthSaveFailed')}
              <Button size="sm" variant="ghost" onClick={store?.retry}>
                {t('retry')}
              </Button>
            </p>
          )}
          {columns.some((item) => savedWidths[item.key] !== undefined) && (
            <Button size="sm" variant="ghost" onClick={resetWidths}>
              {t('resetColumnWidths')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
