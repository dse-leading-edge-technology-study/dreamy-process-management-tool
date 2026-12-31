import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  addDays,
  daysBetween,
  formatDateOnly,
  formatPreferenceDate,
  toUTCDate,
  type DateOnly,
  type DateFormat,
} from '../lib/dateOnly'
import { getLocale, useTranslation } from '../i18n'
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react'
import type { TimelineNavigation } from '../hooks/useTimelineNavigation'
import { Button, IconButton } from './Button'
import { revealInline } from './revealInline'
import { ColumnResizer } from './ColumnResizer'
import { useColumnWidths } from './columnWidthsContext'
import { SelectField } from './Fields'
import {
  axisPeriods,
  fittingLabel,
  timelineHeaderHeight,
  weekLabel,
  type WeekLabelMode,
} from './timelineAxis'
import styles from './timeline.module.css'

export type TimelineScale = 'day' | 'week' | 'month'
// Narrow periods use an abbreviated label, or keep the full label only for assistive technology.
function PeriodLabel({
  labels,
  width,
}: {
  labels: readonly string[]
  width: number
}) {
  const visible = fittingLabel(labels, width)
  if (visible === labels[0])
    return <span className={styles.periodLabel}>{visible}</span>
  return (
    <>
      {visible && (
        <span className={styles.periodLabel} aria-hidden="true">
          {visible}
        </span>
      )}
      <span className={styles.visuallyHidden}>{labels[0]}</span>
    </>
  )
}
export interface TimelineRow {
  id: string
  label: string
  barLabel?: string
  labelIcon?: ReactNode
  labelPrefix?: ReactNode
  parent?: boolean
  labelValues?: Record<string, string>
  start: DateOnly | null
  end: DateOnly | null
  status?: string
  disabled?: boolean
  disabledReason?: string
  color?: string
  group?: boolean
  progress?: number
}
export interface TimelineMilestone {
  id: string
  rowId: string
  date: DateOnly
  label: string
}
export interface TimelineGesturePreview {
  id: string
  start: DateOnly
  end: DateOnly
}
export interface TimelineProps {
  rows: readonly TimelineRow[]
  start: DateOnly
  end: DateOnly
  scale?: TimelineScale
  milestones?: readonly TimelineMilestone[]
  selectedIds?: readonly string[]
  onSelectionChange?: (ids: string[]) => void
  onRowClick?: (row: TimelineRow, event: MouseEvent<HTMLElement>) => void
  onRowActivate?: (row: TimelineRow, event: MouseEvent<HTMLElement>) => void
  onRowDoubleClick?: (row: TimelineRow) => void
  onRowContextMenu?: (row: TimelineRow) => void
  onMove?: (id: string, start: DateOnly, end: DateOnly) => void
  onResize?: (id: string, start: DateOnly, end: DateOnly) => void
  holidays?: readonly DateOnly[]
  isWorkingDay?: (date: DateOnly) => boolean
  compressHolidays?: boolean
  rowHeight?: number
  density?: 'compact' | 'standard'
  height?: number
  fill?: boolean
  locale?: string
  dateFormat?: DateFormat
  weekStartsOn?: 0 | 1
  navigation?: TimelineNavigation
  scrollLeft?: number
  scrollTop?: number
  onScrollChange?: (position: { scrollLeft: number; scrollTop: number }) => void
  onVisibleRangeChange?: (startIndex: number, endIndex: number) => void
  renderOverlay?: (context: {
    rows: readonly TimelineRow[]
    position: (date: DateOnly) => number
    rowHeight: number
    width: number
    gesturePreview: TimelineGesturePreview | null
    milestoneRowIds: ReadonlySet<string>
  }) => ReactNode
  labelWidth?: number
  labelResizeDisabled?: boolean
  onLabelWidthChange?: (width: number) => void
  labelColumns?: readonly {
    id: string
    label: string
    minWidth?: number
    grow?: boolean
  }[]
  // Unique key per screen for saving the label column widths the user changes.
  labelColumnsId?: string
  labelControls?: ReactNode
  // Hide the label pane when another view (such as a side-by-side list) already shows the rows.
  showLabels?: boolean
  weekLabelMode?: WeekLabelMode
  onWeekLabelModeChange?: (mode: WeekLabelMode) => void
  showWeekLabelModeSelector?: boolean
  regionLabel?: string
  allowIsoWeekLabels?: boolean
  renderRowLabel?: (row: TimelineRow) => ReactNode
  renderTrack?: (
    row: TimelineRow,
    context: {
      firstDate: DateOnly
      lastDate: DateOnly
      position: (date: DateOnly) => number
    },
  ) => ReactNode
}
const labelColumnMinWidth = 48
const labelColumnMaxWidth = 600
const labelColumnGap = 8
// Padding and the selection checkbox or column controls beside the columns.
const labelPaneExtraWidth = 32
const labelPaneMinWidth = 160
const labelPaneMaxWidth = 960
function BarText({ children }: { children: string }) {
  const [outside, setOutside] = useState(false)
  return (
    <span
      className={styles.barText}
      data-outside={outside}
      ref={(element) => {
        if (!element) return
        const observer = new ResizeObserver(() => {
          const button = element.parentElement
          if (button) setOutside(element.scrollWidth + 16 > button.clientWidth)
        })
        observer.observe(element)
        if (element.parentElement) observer.observe(element.parentElement)
        return () => observer.disconnect()
      }}
    >
      {children}
    </span>
  )
}
export function Timeline({
  rows,
  start,
  end,
  scale = 'day',
  milestones = [],
  selectedIds = [],
  onSelectionChange,
  onRowClick,
  onRowActivate,
  onRowDoubleClick,
  onRowContextMenu,
  onMove,
  onResize,
  holidays = [],
  isWorkingDay,
  compressHolidays = false,
  rowHeight: requestedRowHeight = 40,
  density = 'standard',
  height = 480,
  fill = false,
  locale = getLocale(),
  dateFormat,
  weekStartsOn = 1,
  navigation,
  scrollLeft,
  scrollTop,
  onScrollChange,
  onVisibleRangeChange,
  renderOverlay,
  labelWidth,
  labelResizeDisabled = false,
  onLabelWidthChange,
  labelColumns,
  labelColumnsId = 'timeline',
  labelControls,
  showLabels = true,
  weekLabelMode: requestedWeekLabelMode,
  onWeekLabelModeChange,
  showWeekLabelModeSelector = true,
  regionLabel,
  allowIsoWeekLabels = true,
  renderRowLabel,
  renderTrack,
}: TimelineProps) {
  const { t } = useTranslation('common')
  const displayDate = (value: DateOnly) =>
    dateFormat
      ? formatPreferenceDate(value, dateFormat)
      : formatDateOnly(value, locale)
  const container = useRef<HTMLDivElement>(null)
  const suppressClick = useRef<string | null>(null)
  const activeGesture = useRef<(() => void) | null>(null)
  const [gesturePreview, setGesturePreview] =
    useState<TimelineGesturePreview | null>(null)
  const [resizingWidth, setResizingWidth] = useState<number | null>(null)
  const [ownWeekLabelMode, setOwnWeekLabelMode] =
    useState<WeekLabelMode>('start')
  const weekLabelMode = requestedWeekLabelMode ?? ownWeekLabelMode
  const setWeekLabelMode = (mode: WeekLabelMode) => {
    setOwnWeekLabelMode(mode)
    onWeekLabelModeChange?.(mode)
  }
  const activeWeekLabelMode =
    weekLabelMode === 'iso' && !allowIsoWeekLabels ? 'start' : weekLabelMode
  const [viewportWidth, setViewportWidth] = useState(0)
  const [ownLeft, setOwnLeft] = useState(0)
  const milestoneRowIds = new Set(
    milestones.map((milestone) => milestone.rowId),
  )
  const labelColumnWidths = useColumnWidths(labelColumnsId)
  const [labelColumnDraft, setLabelColumnDraft] = useState<{
    id: string
    width: number
  } | null>(null)
  const labelHeaders = useRef(new Map<string, HTMLElement>())
  const labelGrid = useRef<HTMLDivElement>(null)
  const labelLeadContent = useRef<HTMLSpanElement>(null)
  const labelColumnHint = useId()
  const [labelRendered, setLabelRendered] = useState<Record<string, number>>({})
  // Measured header layout: the lead slot's content, the column grid, and the
  // corner's padding and controls beside the columns.
  const [labelLayout, setLabelLayout] = useState({ lead: 0, grid: 0, extra: 0 })
  const labelColumnIds = labelColumns?.map((column) => column.id).join('|')
  const hasSavedLabelWidths = Boolean(
    labelColumns?.some(
      (column) => labelColumnWidths.widths[column.id] !== undefined,
    ),
  )
  // The header's controls and the rows' checkboxes share a slot of one width
  // in front of the columns, so header and row columns start at the same x.
  const hasLabelLead =
    Boolean(labelColumns) &&
    (Boolean(labelControls) ||
      hasSavedLabelWidths ||
      Boolean(onSelectionChange))
  useEffect(() => {
    const grid = labelGrid.current
    const head = grid?.parentElement
    const corner = head?.parentElement
    const others = corner
      ? [...corner.children].filter(
          (child): child is HTMLElement =>
            child !== head &&
            child instanceof HTMLElement &&
            getComputedStyle(child).position !== 'absolute',
        )
      : []
    const update = () => {
      let extra = 0
      if (corner) {
        const style = getComputedStyle(corner)
        const gap = Number.parseFloat(style.columnGap) || 0
        extra = others
          .filter((child) => child.offsetParent !== null)
          .reduce(
            (total, child) => total + child.getBoundingClientRect().width + gap,
            (Number.parseFloat(style.paddingLeft) || 0) +
              (Number.parseFloat(style.paddingRight) || 0) +
              (Number.parseFloat(style.borderRightWidth) || 0),
          )
      }
      const next = {
        lead: Math.ceil(
          labelLeadContent.current?.getBoundingClientRect().width ?? 0,
        ),
        grid: Math.round(grid?.getBoundingClientRect().width ?? 0),
        extra: Math.ceil(extra),
      }
      setLabelLayout((current) =>
        current.lead === next.lead &&
        current.grid === next.grid &&
        current.extra === next.extra
          ? current
          : next,
      )
      const rendered: Record<string, number> = {}
      for (const [id, element] of labelHeaders.current) {
        const width = Math.round(element.getBoundingClientRect().width)
        if (width > 0) rendered[id] = width
      }
      setLabelRendered((current) =>
        Object.keys(rendered).length === Object.keys(current).length &&
        Object.entries(rendered).every(([id, width]) => current[id] === width)
          ? current
          : rendered,
      )
    }
    const observer = new ResizeObserver(update)
    for (const element of [
      ...labelHeaders.current.values(),
      ...others,
      ...(grid ? [grid] : []),
      ...(labelLeadContent.current ? [labelLeadContent.current] : []),
    ])
      observer.observe(element)
    update()
    return () => observer.disconnect()
  }, [labelColumnIds, showLabels, scale, hasLabelLead])
  const labelLeadWidth = hasLabelLead
    ? Math.max(labelLayout.lead, onSelectionChange ? 16 : 0)
    : 0
  const labelColumnCount = labelColumns?.length ?? 0
  // Everything in the pane besides the columns themselves.
  const labelPaneOverhead =
    (labelLayout.extra || labelPaneExtraWidth) +
    (hasLabelLead ? labelLeadWidth + labelColumnGap : 0) +
    labelColumnGap * Math.max(0, labelColumnCount - 1)
  // Changed columns must fit in the widest pane, so the pane never cuts off
  // a column or its resize handle.
  const labelColumnsBudget = labelPaneMaxWidth - labelPaneOverhead
  const columnMin = (id: string) =>
    Math.max(
      labelColumnMinWidth,
      labelColumns?.find((column) => column.id === id)?.minWidth ?? 0,
    )
  const labelColumnWidthMap = (() => {
    const result: Record<string, number> = {}
    if (!labelColumns) return result
    for (const column of labelColumns) {
      const saved =
        labelColumnDraft?.id === column.id
          ? labelColumnDraft.width
          : labelColumnWidths.widths[column.id]
      if (saved !== undefined)
        result[column.id] = Math.max(
          columnMin(column.id),
          Math.min(labelColumnMaxWidth, saved),
        )
    }
    let excess =
      labelColumns.reduce(
        (total, column) => total + (result[column.id] ?? columnMin(column.id)),
        0,
      ) - labelColumnsBudget
    for (const column of [...labelColumns].reverse()) {
      if (excess <= 0) break
      const width = result[column.id]
      if (width === undefined) continue
      const cut = Math.min(excess, width - columnMin(column.id))
      result[column.id] = width - cut
      excess -= cut
    }
    return result
  })()
  const labelColumnWidth = (id: string): number | undefined =>
    labelColumnWidthMap[id]
  const labelColumnMax = (id: string) =>
    Math.max(
      columnMin(id),
      Math.min(
        labelColumnMaxWidth,
        labelColumnsBudget -
          (labelColumns ?? [])
            .filter((column) => column.id !== id)
            .reduce(
              (total, column) =>
                total +
                (labelColumnWidth(column.id) ??
                  labelRendered[column.id] ??
                  columnMin(column.id)),
              0,
            ),
      ),
    )
  const labelColumnsCustomized = Boolean(
    labelColumns?.some(
      (column) => column.minWidth || labelColumnWidth(column.id) !== undefined,
    ),
  )
  // Changed label columns keep their width; the pane grows to fit them.
  const labelColumnsWidth = labelColumns
    ? labelColumns.reduce(
        (total, column) =>
          total + (labelColumnWidth(column.id) ?? columnMin(column.id)),
        labelPaneOverhead,
      )
    : 0
  // For the default single label (resource or WBS), leave dates in sight
  // on first load. Explicit and saved widths still take precedence.
  const defaultLabelWidth = viewportWidth
    ? Math.min(240, viewportWidth - labelPaneMinWidth)
    : 240
  const minimumPaneWidth = Math.max(
    labelPaneMinWidth,
    labelColumnsCustomized ? labelColumnsWidth : 0,
  )
  const clampWidth = (value: number) =>
    Math.max(minimumPaneWidth, Math.min(labelPaneMaxWidth, value))
  const paneWidth = showLabels
    ? clampWidth(resizingWidth ?? labelWidth ?? defaultLabelWidth)
    : 0
  function changeLabelColumnWidth(id: string, width: number | undefined) {
    if (!labelColumns) return
    const next = { ...labelColumnWidths.widths }
    if (width === undefined) delete next[id]
    else {
      // Keep the other columns at their current widths.
      for (const column of labelColumns)
        if (next[column.id] === undefined && column.id !== id) {
          const measured = labelHeaders.current
            .get(column.id)
            ?.getBoundingClientRect().width
          if (measured) next[column.id] = Math.round(measured)
        }
      next[id] = width
    }
    labelColumnWidths.save(next)
  }
  const rowHeight = requestedRowHeight
  const axisTierHeight = density === 'compact' ? 20 : 28
  const length = daysBetween(start, end) + 1
  const headerHeight = timelineHeaderHeight(scale, axisTierHeight)
  const dayWidth = scale === 'day' ? 36 : scale === 'week' ? 18 : 8
  const holidaySet = new Set(holidays)
  const days = Array.from({ length: Math.max(0, length) }, (_, index) => {
    const date = addDays(start, index)
    const working = isWorkingDay
      ? isWorkingDay(date)
      : ![0, 6].includes(toUTCDate(date).getUTCDay())
    return {
      date,
      holiday: holidaySet.has(date) || !working,
    }
  })
  const dates = days.map((day) => day.date)
  const years = axisPeriods(dates, 'year', weekStartsOn)
  const months = axisPeriods(dates, 'month', weekStartsOn)
  // ISO week numbers only describe Monday-to-Sunday periods.
  const weeks = axisPeriods(
    dates,
    'week',
    activeWeekLabelMode === 'iso' ? 1 : weekStartsOn,
  )
  const baseWidths: number[] = days.map((day) =>
    day.holiday && compressHolidays ? 6 : dayWidth,
  )
  const widthKey = compressHolidays ? baseWidths.join(',') : ''
  const widths = [...baseWidths]
  if (scale === 'month') {
    for (const month of months) {
      const periodWidth = widths
        .slice(month.startIndex, month.endIndex)
        .reduce((sum, value) => sum + value, 0)
      const factor = Math.max(1, 90 / periodWidth)
      for (let index = month.startIndex; index < month.endIndex; index++)
        widths[index] *= factor
    }
    const total = widths.reduce((sum, value) => sum + value, 0)
    const factor = total ? Math.max(1, (viewportWidth - paneWidth) / total) : 1
    widths.forEach((value, index) => (widths[index] = value * factor))
  }
  const offsets = [0]
  widths.forEach((width) => offsets.push(offsets[offsets.length - 1] + width))
  const width = offsets[offsets.length - 1]
  // Dates outside the range follow the fitted scale of the nearest displayed day.
  const outsideDayWidth = (index: number) =>
    days.length ? (dayWidth * widths[index]) / baseWidths[index] : dayWidth
  const leadingDayWidth = outsideDayWidth(0)
  const trailingDayWidth = outsideDayWidth(days.length - 1)
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => container.current,
    estimateSize: () => rowHeight,
    overscan: 8,
    scrollMargin: headerHeight,
    initialRect: { width: 1000, height },
  })
  const axisVirtualizer = useVirtualizer({
    horizontal: true,
    count: days.length,
    getScrollElement: () => container.current,
    estimateSize: (index) => widths[index],
    overscan: 10,
    paddingStart: paneWidth,
    initialRect: { width: 1000, height },
  })
  const visibleStart = rowVirtualizer.range?.startIndex ?? 0
  const visibleEnd =
    rowVirtualizer.range?.endIndex ??
    Math.min(rows.length - 1, Math.ceil(height / rowHeight) - 1)
  const hasDays = length > 0
  useEffect(() => {
    const element = container.current
    if (!element) return
    const observer = new ResizeObserver(() =>
      setViewportWidth(element.clientWidth),
    )
    setViewportWidth(element.clientWidth)
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasDays])
  useEffect(() => {
    axisVirtualizer.measure()
  }, [
    axisVirtualizer,
    scale,
    compressHolidays,
    viewportWidth,
    paneWidth,
    start,
    end,
    widthKey,
  ])
  useEffect(() => {
    if (rows.length) onVisibleRangeChange?.(visibleStart, visibleEnd)
  }, [visibleStart, visibleEnd, rows.length, onVisibleRangeChange])
  useEffect(() => {
    const element = container.current
    if (!element) return
    if (scrollLeft !== undefined && element.scrollLeft !== scrollLeft)
      element.scrollLeft = scrollLeft
    if (scrollTop !== undefined && element.scrollTop !== scrollTop)
      element.scrollTop = scrollTop
  }, [scrollLeft, scrollTop])
  useEffect(() => () => activeGesture.current?.(), [])
  const resizePane = (event: PointerEvent<HTMLDivElement>) => {
    if (!onLabelWidthChange || labelResizeDisabled || activeGesture.current)
      return
    event.preventDefault()
    const element = event.currentTarget
    const initial = event.clientX
    const initialWidth = paneWidth
    const pointerId = event.pointerId
    const nextWidth = (clientX: number) =>
      clampWidth(initialWidth + clientX - initial)
    const cleanup = () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', finish)
      element.removeEventListener('pointercancel', cancel)
      element.removeEventListener('lostpointercapture', cancel)
      activeGesture.current = null
      if (element.hasPointerCapture(pointerId))
        element.releasePointerCapture(pointerId)
    }
    const move = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId === pointerId)
        setResizingWidth(nextWidth(pointer.clientX))
    }
    const finish = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      cleanup()
      setResizingWidth(null)
      onLabelWidthChange(nextWidth(pointer.clientX))
    }
    const cancel = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      cleanup()
      setResizingWidth(null)
    }
    element.setPointerCapture(pointerId)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', finish)
    element.addEventListener('pointercancel', cancel)
    element.addEventListener('lostpointercapture', cancel)
    activeGesture.current = cleanup
  }
  const position = (date: DateOnly) => {
    const index = daysBetween(start, date)
    if (index < 0) return index * leadingDayWidth
    if (index >= days.length)
      return width + (index - days.length) * trailingDayWidth
    return offsets[index]
  }
  const dateAt = (value: number) => {
    // Absorb floating-point error from fractional monthly widths at day boundaries.
    const pixel = value + 1e-6
    if (pixel < 0) return addDays(start, Math.floor(pixel / leadingDayWidth))
    const index = offsets.findIndex((offset) => offset > pixel) - 1
    return addDays(
      start,
      index < 0
        ? days.length + Math.floor((pixel - width) / trailingDayWidth)
        : index,
    )
  }
  // Keep wide labels accessible at their saved size, but let them scroll
  // away when pinning would cover the date axis and its controls.
  const pinLabels = viewportWidth - paneWidth >= labelPaneMinWidth
  const offset = scrollLeft ?? ownLeft
  const unpinnedWidth = pinLabels ? 0 : paneWidth
  const visibleLeft = Math.max(0, offset - unpinnedWidth)
  const visibleRight = Math.min(width, offset + viewportWidth - paneWidth)
  const todayX =
    navigation && navigation.today >= start && navigation.today <= end
      ? position(navigation.today)
      : undefined
  function locate(
    element: HTMLDivElement,
    date: DateOnly,
    align: 'start' | 'center',
  ) {
    const visibleWidth = viewportWidth - (pinLabels ? paneWidth : 0)
    element.scrollLeft = Math.max(
      0,
      position(date) +
        unpinnedWidth -
        (align === 'center' ? visibleWidth / 2 : 0),
    )
  }
  // Wait for the sticky column and actual viewport. Hidden list mode has
  // no width and must not consume the initial position.
  const target = navigation?.target
  const placeTarget = useEffectEvent(() => {
    const element = container.current
    if (
      !element?.clientWidth ||
      !target ||
      target.date < start ||
      target.date > end
    )
      return
    locate(element, target.date, target.align)
    if (target.rowId) {
      const index = rows.findIndex((row) => row.id === target.rowId)
      const top = index * rowHeight
      if (
        index >= 0 &&
        (top < element.scrollTop ||
          top + rowHeight >
            element.scrollTop + element.clientHeight - headerHeight)
      )
        element.scrollTop = top
    }
    onScrollChange?.({
      scrollLeft: element.scrollLeft,
      scrollTop: element.scrollTop,
    })
    navigation?.onPositioned()
  })
  useEffect(() => {
    if (viewportWidth && target) placeTarget()
  }, [target, viewportWidth, paneWidth, start, end])
  const visibleDays = axisVirtualizer.getVirtualItems()
  const gesture = (
    event: PointerEvent<HTMLElement>,
    row: TimelineRow,
    mode: 'move' | 'start' | 'end',
  ) => {
    suppressClick.current = null
    if (
      event.button !== 0 ||
      activeGesture.current ||
      row.disabled ||
      !row.start ||
      !row.end ||
      (mode === 'move' ? !onMove : !onResize)
    )
      return
    const rowStart = row.start,
      rowEnd = row.end
    if (mode !== 'move') event.preventDefault()
    event.stopPropagation()
    const element = event.currentTarget
    element.focus({ preventScroll: true })
    const ownerDocument = element.ownerDocument
    const initial = event.clientX
    const pointerId = event.pointerId
    const datesAt = (clientX: number) => {
      const anchor = mode === 'end' ? rowEnd : rowStart
      const delta =
        clientX === initial
          ? 0
          : daysBetween(anchor, dateAt(position(anchor) + (clientX - initial)))
      if (mode === 'move')
        return {
          delta,
          start: addDays(rowStart, delta),
          end: addDays(rowEnd, delta),
        }
      if (mode === 'start')
        return {
          delta,
          start: addDays(
            rowStart,
            Math.min(delta, daysBetween(rowStart, rowEnd)),
          ),
          end: rowEnd,
        }
      return {
        delta,
        start: rowStart,
        end: addDays(rowEnd, Math.max(delta, -daysBetween(rowStart, rowEnd))),
      }
    }
    const cleanup = () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', finish)
      element.removeEventListener('pointercancel', cancel)
      ownerDocument.removeEventListener('lostpointercapture', loseCapture, true)
      activeGesture.current = null
      if (element.hasPointerCapture(pointerId))
        element.releasePointerCapture(pointerId)
    }
    const move = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      const { start, end } = datesAt(pointer.clientX)
      setGesturePreview((current) =>
        current?.id === row.id && current.start === start && current.end === end
          ? current
          : { id: row.id, start, end },
      )
    }
    const finish = (up: globalThis.PointerEvent) => {
      if (up.pointerId !== pointerId) return
      const { delta, start, end } = datesAt(up.clientX)
      cleanup()
      setGesturePreview(null)
      if (!delta) return
      if (mode === 'move') suppressClick.current = row.id
      if (mode === 'move') onMove?.(row.id, start, end)
      else onResize?.(row.id, start, end)
    }
    const cancel = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      cleanup()
      setGesturePreview(null)
    }
    const loseCapture = (pointer: globalThis.PointerEvent) => {
      if (pointer.target === element || pointer.target === ownerDocument)
        cancel(pointer)
    }
    element.setPointerCapture(pointerId)
    activeGesture.current = cleanup
    setGesturePreview({ id: row.id, start: rowStart, end: rowEnd })
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', finish)
    element.addEventListener('pointercancel', cancel)
    ownerDocument.addEventListener('lostpointercapture', loseCapture, true)
  }
  if (length <= 0) return <div role="status">{t('empty')}</div>
  return (
    <>
      <div
        ref={container}
        className={styles.viewport}
        data-fill={fill || undefined}
        style={
          {
            height: fill
              ? undefined
              : Math.min(
                  height,
                  headerHeight + rowVirtualizer.getTotalSize() + 18,
                ),
            '--label-left': pinLabels ? '0px' : 'auto',
            '--axis-left': pinLabels ? `${paneWidth}px` : '0px',
            scrollPaddingTop: headerHeight,
            '--label-width': `${paneWidth}px`,
            '--label-lead': `${labelLeadWidth}px`,
            ...(labelLayout.grid > 0
              ? { '--label-grid-width': `${labelLayout.grid}px` }
              : undefined),
            '--label-columns': labelColumns?.length
              ? labelColumns
                  .map((column) => {
                    const width = labelColumnWidth(column.id)
                    return width === undefined
                      ? `minmax(${labelColumnsCustomized ? columnMin(column.id) : 0}px, ${column.grow ? '3fr' : '1fr'})`
                      : `${width}px`
                  })
                  .join(' ')
              : 'minmax(0, 1fr)',
            '--axis-tier-height': `${axisTierHeight}px`,
            '--axis-day-top': `${axisTierHeight * 2}px`,
          } as CSSProperties
        }
        role="region"
        aria-label={regionLabel ?? t('timeline')}
        tabIndex={0}
        onFocusCapture={({ currentTarget, target }) => {
          if (
            !target.matches(':focus-visible') ||
            target === currentTarget ||
            (pinLabels && target.closest(`.${styles.corner}, .${styles.label}`))
          )
            return
          revealInline(currentTarget, target, pinLabels ? paneWidth : 0)
        }}
        onScroll={({ currentTarget: element }) => {
          if (navigation && element.clientWidth) {
            if (scrollLeft === undefined) setOwnLeft(element.scrollLeft)
            navigation.remember?.(
              dateAt(Math.max(0, element.scrollLeft - unpinnedWidth)),
            )
          }
          onScrollChange?.({
            scrollLeft: element.scrollLeft,
            scrollTop: element.scrollTop,
          })
        }}
      >
        <div style={{ width: width + paneWidth, minWidth: '100%' }}>
          <div className={styles.axis} style={{ height: headerHeight }}>
            {showLabels && (
              <div
                className={styles.corner}
                data-label-columns={labelColumns ? true : undefined}
              >
                {labelColumns ? (
                  <div className={styles.labelHead}>
                    {hasLabelLead && (
                      <span className={styles.labelLead}>
                        <span ref={labelLeadContent}>
                          {labelControls}
                          {hasSavedLabelWidths && (
                            <IconButton
                              label={t('resetColumnWidths')}
                              size="compact"
                              variant="ghost"
                              onClick={() => {
                                const next = { ...labelColumnWidths.widths }
                                for (const column of labelColumns)
                                  delete next[column.id]
                                labelColumnWidths.save(next)
                              }}
                            >
                              <RotateCcw size={14} aria-hidden="true" />
                            </IconButton>
                          )}
                        </span>
                      </span>
                    )}
                    <div className={styles.labelColumns} ref={labelGrid}>
                      {labelColumns.map((column) => (
                        <span
                          key={column.id}
                          className={styles.labelHeader}
                          ref={(element) => {
                            if (element)
                              labelHeaders.current.set(column.id, element)
                            else labelHeaders.current.delete(column.id)
                          }}
                        >
                          <span title={column.label}>{column.label}</span>
                          <ColumnResizer
                            name={column.label}
                            width={
                              labelColumnWidth(column.id) ??
                              labelRendered[column.id] ??
                              columnMin(column.id)
                            }
                            min={columnMin(column.id)}
                            max={labelColumnMax(column.id)}
                            measure={() =>
                              labelHeaders.current
                                .get(column.id)
                                ?.getBoundingClientRect().width ||
                              labelColumnWidth(column.id) ||
                              columnMin(column.id)
                            }
                            describedBy={labelColumnHint}
                            onPreview={(width) =>
                              setLabelColumnDraft(
                                width === null
                                  ? null
                                  : { id: column.id, width },
                              )
                            }
                            onChange={(width) =>
                              changeLabelColumnWidth(column.id, width)
                            }
                            onReset={() =>
                              changeLabelColumnWidth(column.id, undefined)
                            }
                          />
                        </span>
                      ))}
                      <span id={labelColumnHint} hidden>
                        {t('columnWidthHint')}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    {labelControls}
                    {t('timeline')}
                  </>
                )}
                {showWeekLabelModeSelector && scale === 'week' && (
                  <SelectField
                    native
                    label={t('weekDisplay')}
                    value={activeWeekLabelMode}
                    onChange={(value) => {
                      if (
                        value === 'start' ||
                        value === 'iso' ||
                        value === 'month'
                      )
                        setWeekLabelMode(value)
                    }}
                    options={[
                      { value: 'start', label: t('weekStartDate') },
                      ...(allowIsoWeekLabels
                        ? [{ value: 'iso', label: t('isoWeekNumber') }]
                        : []),
                      { value: 'month', label: t('monthWeekNumber') },
                    ]}
                  />
                )}
                {onLabelWidthChange && (
                  <div
                    className={styles.paneHandle}
                    role="separator"
                    aria-label={t('timelineLabelWidth')}
                    aria-orientation="vertical"
                    aria-valuemin={minimumPaneWidth}
                    aria-valuemax={960}
                    aria-valuenow={paneWidth}
                    aria-disabled={labelResizeDisabled || undefined}
                    title={labelResizeDisabled ? t('loading') : undefined}
                    tabIndex={0}
                    onPointerDown={resizePane}
                    onKeyDown={(event) => {
                      if (labelResizeDisabled) return
                      const value =
                        event.key === 'Home'
                          ? 160
                          : event.key === 'End'
                            ? 960
                            : event.key === 'ArrowLeft'
                              ? paneWidth - 20
                              : event.key === 'ArrowRight'
                                ? paneWidth + 20
                                : null
                      if (value !== null) {
                        event.preventDefault()
                        onLabelWidthChange(clampWidth(value))
                      }
                    }}
                  />
                )}
              </div>
            )}
            <div className={styles.axisDays} style={{ width }}>
              {[
                { unit: 'year' as const, periods: years },
                { unit: 'month' as const, periods: months },
              ].map(({ unit, periods }, tier) => (
                <div
                  className={styles.axisTier}
                  key={unit}
                  style={{ top: tier * axisTierHeight }}
                >
                  {periods.map((period) => {
                    const label = formatDateOnly(
                      period.date,
                      locale,
                      unit === 'year'
                        ? { year: 'numeric' }
                        : { month: 'short' },
                    )
                    const compact =
                      unit === 'year'
                        ? period.date.slice(2, 4)
                        : String(Number(period.date.slice(5, 7)))
                    const periodWidth =
                      offsets[period.endIndex] - offsets[period.startIndex]
                    return (
                      <div
                        className={styles.axisPeriod}
                        key={period.date}
                        style={{
                          left: offsets[period.startIndex],
                          width: periodWidth,
                        }}
                        title={label}
                      >
                        <PeriodLabel
                          labels={[label, compact]}
                          width={periodWidth}
                        />
                      </div>
                    )
                  })}
                </div>
              ))}
              {scale === 'week' && (
                <div
                  className={styles.axisTier}
                  style={{ top: axisTierHeight * 2 }}
                >
                  {weeks.map((period) => {
                    const week = weekLabel(
                      period.date,
                      activeWeekLabelMode,
                      locale,
                      dateFormat,
                      weekStartsOn,
                    )
                    const label =
                      activeWeekLabelMode === 'start'
                        ? week.label
                        : activeWeekLabelMode === 'iso'
                          ? t('weekNumber', { number: week.number })
                          : t('weekOfMonth', {
                              month: week.month,
                              number: week.number,
                            })
                    const compact =
                      activeWeekLabelMode === 'start'
                        ? String(Number(period.date.slice(8)))
                        : String(week.number)
                    const periodWidth =
                      offsets[period.endIndex] - offsets[period.startIndex]
                    return (
                      <div
                        className={styles.axisPeriod}
                        key={period.date}
                        style={{
                          left: offsets[period.startIndex],
                          width: periodWidth,
                        }}
                        title={displayDate(period.date)}
                      >
                        <PeriodLabel
                          labels={[label, compact]}
                          width={periodWidth}
                        />
                      </div>
                    )
                  })}
                </div>
              )}
              {scale === 'day' &&
                visibleDays.map((item) => {
                  const day = days[item.index]
                  return (
                    <div
                      className={styles.axisDay}
                      data-holiday={day.holiday}
                      key={day.date}
                      style={{
                        left: offsets[item.index],
                        width: item.size,
                        // Keep the date in the tooltip and accessibility tree when the cell is too narrow.
                        fontSize:
                          compressHolidays && day.holiday ? 0 : undefined,
                      }}
                      title={displayDate(day.date)}
                    >
                      <span>{Number(day.date.slice(8))}</span>
                      <span>
                        {formatDateOnly(day.date, locale, { weekday: 'short' })}
                      </span>
                    </div>
                  )
                })}
              {navigation && todayX !== undefined && (
                <span
                  role="img"
                  aria-label={t('todayMarker', {
                    date: displayDate(navigation.today),
                  })}
                  className={styles.todayLine}
                  style={{ left: todayX }}
                />
              )}
            </div>
          </div>
          <div
            className={styles.body}
            style={{ height: rowVirtualizer.getTotalSize() }}
          >
            {todayX !== undefined && (
              <span
                aria-hidden="true"
                className={styles.todayLine}
                style={{ left: paneWidth + todayX }}
              />
            )}
            {renderOverlay && (
              <div
                className={styles.featureOverlay}
                style={{
                  left: paneWidth,
                  width,
                  overflow: 'hidden',
                  zIndex: 2,
                }}
              >
                {renderOverlay({
                  rows,
                  position,
                  rowHeight,
                  width,
                  gesturePreview,
                  milestoneRowIds,
                })}
              </div>
            )}
            {rowVirtualizer.getVirtualItems().map((item) => {
              const row = rows[item.index]
              const rowStart = row.start,
                rowEnd = row.end
              const left = rowStart ? Math.max(0, position(rowStart)) : 0
              const right = rowEnd
                ? Math.min(width, position(addDays(rowEnd, 1)))
                : 0
              const point =
                rowStart && rowEnd
                  ? undefined
                  : milestones.find(
                      (item) =>
                        item.rowId === row.id &&
                        item.date >= start &&
                        item.date <= end,
                    )
              const first = point?.date ?? rowStart
              const last = point?.date ?? rowEnd
              const before = point
                ? position(point.date) + 5 <= visibleLeft
                : right <= visibleLeft
              const after = point
                ? position(point.date) - 5 >= visibleRight
                : left >= visibleRight
              const jumpDate =
                navigation &&
                visibleRight - visibleLeft >= 40 &&
                first &&
                last &&
                first <= end &&
                last >= start
                  ? before
                    ? last
                    : after
                      ? first
                      : undefined
                  : undefined
              const preview =
                gesturePreview?.id === row.id ? gesturePreview : null
              const previewLeft = preview
                ? Math.max(0, position(preview.start))
                : 0
              const previewRight = preview
                ? Math.min(width, position(addDays(preview.end, 1)))
                : 0
              const selected = selectedIds.includes(row.id)
              const actionLabel =
                onRowClick && !(labelColumns && row.labelValues) ? (
                  <button
                    onClick={(event) => onRowClick(row, event)}
                    title={row.label}
                  >
                    {row.label}
                  </button>
                ) : null
              return (
                <div
                  key={row.id}
                  className={styles.row}
                  data-selected={selected}
                  data-group={row.group}
                  data-has-milestones={milestoneRowIds.has(row.id)}
                  onDoubleClick={(event) => {
                    if (
                      !row.group &&
                      !(event.target instanceof HTMLInputElement)
                    )
                      onRowDoubleClick?.(row)
                  }}
                  onContextMenu={(event) => {
                    if (row.group || !onRowContextMenu) return
                    event.preventDefault()
                    onRowContextMenu(row)
                  }}
                  onKeyDown={(event) => {
                    if (
                      !row.group &&
                      onRowContextMenu &&
                      (event.key === 'ContextMenu' ||
                        (event.shiftKey && event.key === 'F10'))
                    ) {
                      event.preventDefault()
                      onRowContextMenu(row)
                    }
                  }}
                  style={{
                    top: item.start - headerHeight,
                    height: item.size,
                    width: width + paneWidth,
                  }}
                >
                  {showLabels && (
                    <div className={styles.label}>
                      {(() => {
                        const checkbox =
                          onSelectionChange && !row.group ? (
                            <input
                              type="checkbox"
                              aria-label={t('selectRow', { label: row.label })}
                              checked={selected}
                              onChange={() =>
                                onSelectionChange(
                                  selected
                                    ? selectedIds.filter((id) => id !== row.id)
                                    : [...selectedIds, row.id],
                                )
                              }
                            />
                          ) : null
                        return hasLabelLead ? (
                          <span className={styles.labelLead}>{checkbox}</span>
                        ) : (
                          checkbox
                        )
                      })()}
                      <div className={styles.labelText}>
                        {renderRowLabel ? (
                          renderRowLabel(row)
                        ) : row.group ? (
                          <strong title={row.label}>{row.label}</strong>
                        ) : labelColumns && row.labelValues ? (
                          <div className={styles.labelColumns}>
                            {labelColumns.map((column) => (
                              <span
                                key={column.id}
                                className={
                                  column.id === 'name' &&
                                  (row.labelIcon || row.labelPrefix)
                                    ? styles.iconLabel
                                    : undefined
                                }
                                title={row.labelValues?.[column.id]}
                              >
                                {column.id === 'name' && row.labelPrefix}
                                {column.id === 'name' && row.labelIcon}
                                {onRowClick && column.id === 'name' ? (
                                  <button
                                    onClick={(event) => onRowClick(row, event)}
                                  >
                                    {row.labelValues?.[column.id]}
                                  </button>
                                ) : (
                                  row.labelValues?.[column.id]
                                )}
                              </span>
                            ))}
                          </div>
                        ) : row.labelIcon || row.labelPrefix ? (
                          <span className={styles.iconLabel} title={row.label}>
                            {row.labelPrefix}
                            {row.labelIcon}
                            {actionLabel ?? row.label}
                          </span>
                        ) : (
                          (actionLabel ?? (
                            <span title={row.label}>{row.label}</span>
                          ))
                        )}
                        {preview && (
                          <span className={styles.gestureDates} role="status">
                            {t('datePreview')}: {displayDate(preview.start)} –{' '}
                            {displayDate(preview.end)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                  <div
                    className={styles.track}
                    style={{ width }}
                    onClick={(event) => {
                      if (!row.group && event.target === event.currentTarget)
                        onRowActivate?.(row, event)
                    }}
                  >
                    {jumpDate && !gesturePreview && (
                      <IconButton
                        size="sm"
                        label={t(before ? 'earlierBar' : 'laterBar', {
                          name: row.barLabel ?? row.label,
                          date: displayDate(jumpDate),
                        })}
                        className={styles.revealBar}
                        data-direction={before ? 'left' : 'right'}
                        style={{
                          left: before ? visibleLeft + 4 : visibleRight - 4,
                        }}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (!container.current) return
                          locate(container.current, jumpDate, 'center')
                          const track = event.currentTarget.closest(
                            '.' + styles.track,
                          )
                          track
                            ?.querySelector<HTMLElement>(
                              '.' +
                                (point ? styles.milestone : styles.barLabel),
                            )
                            ?.focus({ preventScroll: true })
                        }}
                      >
                        {before ? (
                          <ArrowLeft size={16} aria-hidden />
                        ) : (
                          <ArrowRight size={16} aria-hidden />
                        )}
                      </IconButton>
                    )}
                    {visibleDays
                      .filter((day) => days[day.index].holiday)
                      .map((day) => (
                        <div
                          key={day.index}
                          className={styles.holiday}
                          style={{
                            left: offsets[day.index],
                            width: widths[day.index],
                          }}
                        />
                      ))}
                    {renderTrack &&
                      visibleDays.length > 0 &&
                      renderTrack(row, {
                        firstDate: days[visibleDays[0].index].date,
                        lastDate:
                          days[visibleDays[visibleDays.length - 1].index].date,
                        position,
                      })}
                    {!row.group && rowStart && rowEnd && right > left && (
                      <div
                        className={styles.bar}
                        data-status={row.status}
                        data-parent={row.parent || undefined}
                        data-gesture-active={Boolean(preview)}
                        style={{
                          left,
                          width: right - left,
                          ...(row.color
                            ? ({ '--bar-color': row.color } as CSSProperties)
                            : {}),
                        }}
                      >
                        {row.progress !== undefined && (
                          <span
                            className={styles.progressFill}
                            aria-hidden="true"
                            style={{
                              width: `${Math.max(0, Math.min(100, row.progress))}%`,
                            }}
                          />
                        )}
                        {onResize && (
                          <Button
                            unstyled
                            className={styles.handle}
                            aria-label={`${t('resize')}: ${row.label} (${displayDate(rowStart)})`}
                            disabled={row.disabled}
                            disabledReason={
                              row.disabledReason ??
                              t('disabledReasons.protected')
                            }
                            onPointerDown={(event) =>
                              gesture(event, row, 'start')
                            }
                            onKeyDown={(event) => {
                              if (
                                event.key === 'ArrowLeft' ||
                                event.key === 'ArrowRight'
                              ) {
                                event.preventDefault()
                                onResize(
                                  row.id,
                                  addDays(
                                    rowStart,
                                    event.key === 'ArrowLeft'
                                      ? -1
                                      : Math.min(
                                          1,
                                          daysBetween(rowStart, rowEnd),
                                        ),
                                  ),
                                  rowEnd,
                                )
                              }
                            }}
                          />
                        )}
                        <button
                          className={styles.barLabel}
                          data-movable={Boolean(onMove && !row.disabled)}
                          aria-label={`${row.label}: ${displayDate(rowStart)} – ${displayDate(rowEnd)}`}
                          title={`${row.label}: ${displayDate(rowStart)} – ${displayDate(rowEnd)}`}
                          onClick={(event) => {
                            if (suppressClick.current === row.id) {
                              suppressClick.current = null
                              return
                            }
                            onRowClick?.(row, event)
                            if (onSelectionChange)
                              onSelectionChange(
                                selected
                                  ? selectedIds.filter((id) => id !== row.id)
                                  : [...selectedIds, row.id],
                              )
                          }}
                          onPointerDown={(event) => gesture(event, row, 'move')}
                          onKeyDown={(event) => {
                            if (
                              !row.disabled &&
                              onMove &&
                              (event.key === 'ArrowLeft' ||
                                event.key === 'ArrowRight')
                            ) {
                              event.preventDefault()
                              const delta = event.key === 'ArrowLeft' ? -1 : 1
                              onMove(
                                row.id,
                                addDays(rowStart, delta),
                                addDays(rowEnd, delta),
                              )
                            }
                          }}
                        >
                          <BarText>{row.barLabel ?? row.label}</BarText>
                        </button>
                        {onResize && (
                          <Button
                            unstyled
                            className={styles.handle}
                            aria-label={`${t('resize')}: ${row.label} (${displayDate(rowEnd)})`}
                            disabled={row.disabled}
                            disabledReason={
                              row.disabledReason ??
                              t('disabledReasons.protected')
                            }
                            onPointerDown={(event) =>
                              gesture(event, row, 'end')
                            }
                            onKeyDown={(event) => {
                              if (
                                event.key === 'ArrowLeft' ||
                                event.key === 'ArrowRight'
                              ) {
                                event.preventDefault()
                                onResize(
                                  row.id,
                                  rowStart,
                                  addDays(
                                    rowEnd,
                                    event.key === 'ArrowLeft'
                                      ? Math.max(
                                          -1,
                                          -daysBetween(rowStart, rowEnd),
                                        )
                                      : 1,
                                  ),
                                )
                              }
                            }}
                          />
                        )}
                      </div>
                    )}
                    {preview && previewRight > previewLeft && (
                      <div
                        className={styles.gesturePreview}
                        data-gesture-preview
                        aria-hidden="true"
                        style={{
                          left: previewLeft,
                          width: previewRight - previewLeft,
                        }}
                      />
                    )}
                    {preview && !showLabels && (
                      <span
                        className={`${styles.gestureDates} ${styles.trackGestureDates}`}
                        role="status"
                        style={{ left: previewRight + 4 }}
                      >
                        {t('datePreview')}: {displayDate(preview.start)} –{' '}
                        {displayDate(preview.end)}
                      </span>
                    )}
                    {milestones
                      .filter(
                        (milestone) =>
                          milestone.rowId === row.id &&
                          milestone.date >= start &&
                          milestone.date <= end,
                      )
                      .map((milestone) => (
                        <span
                          key={milestone.id}
                          className={styles.milestone}
                          tabIndex={navigation ? -1 : undefined}
                          style={{
                            left: position(milestone.date),
                            top: rowHeight - 11,
                          }}
                          role="img"
                          aria-label={`${t('milestone')}: ${milestone.label} ${displayDate(milestone.date)}`}
                          title={milestone.label}
                        >
                          ◆
                        </span>
                      ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      {labelColumns && labelColumnWidths.failed && (
        <p className={styles.saveError} role="alert">
          {t('columnWidthSaveFailed')}
          <Button
            size="sm"
            variant="ghost"
            onClick={labelColumnWidths.store?.retry}
          >
            {t('retry')}
          </Button>
        </p>
      )}
    </>
  )
}
