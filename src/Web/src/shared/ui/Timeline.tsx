import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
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
import { Button } from './Button'
import styles from './timeline.module.css'

export type TimelineScale = 'day' | 'week' | 'month'
export interface TimelineRow {
  id: string
  label: string
  barLabel?: string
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
  onRowClick?: (row: TimelineRow) => void
  onMove?: (id: string, start: DateOnly, end: DateOnly) => void
  onResize?: (id: string, start: DateOnly, end: DateOnly) => void
  holidays?: readonly DateOnly[]
  compressHolidays?: boolean
  height?: number
  locale?: string
  dateFormat?: DateFormat
  weekStartsOn?: 0 | 1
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
  labelColumns?: readonly { id: string; label: string }[]
  labelControls?: ReactNode
}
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
  onMove,
  onResize,
  holidays = [],
  compressHolidays = false,
  height = 480,
  locale = getLocale(),
  dateFormat,
  weekStartsOn = 1,
  scrollLeft,
  scrollTop,
  onScrollChange,
  onVisibleRangeChange,
  renderOverlay,
  labelWidth = 240,
  labelResizeDisabled = false,
  onLabelWidthChange,
  labelColumns,
  labelControls,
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
  const milestoneRowIds = new Set(
    milestones.map((milestone) => milestone.rowId),
  )
  const clampWidth = (value: number) => Math.max(160, Math.min(960, value))
  const paneWidth = clampWidth(resizingWidth ?? labelWidth)
  const rowHeight = 40
  const length = daysBetween(start, end) + 1
  const dayWidth = scale === 'day' ? 36 : scale === 'week' ? 18 : 8
  const holidaySet = new Set(holidays)
  const days = Array.from({ length: Math.max(0, length) }, (_, index) => {
    const date = addDays(start, index)
    const weekday = toUTCDate(date).getUTCDay()
    return {
      date,
      holiday: holidaySet.has(date) || weekday === 0 || weekday === 6,
    }
  })
  const widths = days.map((day) =>
    day.holiday && compressHolidays ? 6 : dayWidth,
  )
  const offsets = [0]
  widths.forEach((width) => offsets.push(offsets[offsets.length - 1] + width))
  const width = offsets[offsets.length - 1]
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => container.current,
    estimateSize: () => rowHeight,
    overscan: 8,
    scrollMargin: 40,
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
    if (index < 0) return index * dayWidth
    if (index >= days.length) return width + (index - days.length) * dayWidth
    return offsets[index]
  }
  const dateAt = (pixel: number) => {
    if (pixel < 0) return addDays(start, Math.floor(pixel / dayWidth))
    const index = offsets.findIndex((offset) => offset > pixel) - 1
    return addDays(
      start,
      index < 0 ? days.length + Math.floor((pixel - width) / dayWidth) : index,
    )
  }
  const gesture = (
    event: PointerEvent<HTMLElement>,
    row: TimelineRow,
    mode: 'move' | 'start' | 'end',
  ) => {
    suppressClick.current = null
    if (
      activeGesture.current ||
      row.disabled ||
      !row.start ||
      !row.end ||
      (mode === 'move' ? !onMove : !onResize)
    )
      return
    const rowStart = row.start,
      rowEnd = row.end
    event.preventDefault()
    event.stopPropagation()
    const element = event.currentTarget
    const ownerDocument = element.ownerDocument
    const initial = event.clientX
    const pointerId = event.pointerId
    const datesAt = (clientX: number) => {
      const anchor = mode === 'end' ? rowEnd : rowStart
      const delta = daysBetween(
        anchor,
        dateAt(position(anchor) + clientX - initial),
      )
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
    <div
      ref={container}
      className={styles.viewport}
      // Shrink to the rows so short plans do not leave a large blank area.
      style={
        {
          height: Math.min(height, 40 + rowVirtualizer.getTotalSize() + 18),
          '--label-width': `${paneWidth}px`,
          '--label-columns': `repeat(${labelColumns?.length || 1}, minmax(0, 1fr))`,
        } as CSSProperties
      }
      role="region"
      aria-label={t('timeline')}
      tabIndex={0}
      onScroll={(event) =>
        onScrollChange?.({
          scrollLeft: event.currentTarget.scrollLeft,
          scrollTop: event.currentTarget.scrollTop,
        })
      }
    >
      <div style={{ width: width + paneWidth, minWidth: '100%' }}>
        <div className={styles.axis}>
          <div className={styles.corner}>
            {labelControls}
            {labelColumns ? (
              <div className={styles.labelColumns}>
                {labelColumns.map((column) => (
                  <span key={column.id} title={column.label}>
                    {column.label}
                  </span>
                ))}
              </div>
            ) : (
              t('timeline')
            )}
            {onLabelWidthChange && (
              <div
                className={styles.paneHandle}
                role="separator"
                aria-label={t('timelineLabelWidth')}
                aria-orientation="vertical"
                aria-valuemin={160}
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
          <div className={styles.axisDays} style={{ width }}>
            {axisVirtualizer.getVirtualItems().map((item) => {
              const day = days[item.index]
              const previous = days[item.index - 1]
              const showLabel =
                scale === 'day' ||
                (scale === 'week' &&
                  toUTCDate(day.date).getUTCDay() === weekStartsOn) ||
                (scale === 'month' &&
                  (!previous ||
                    previous.date.slice(0, 7) !== day.date.slice(0, 7)))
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
                      scale === 'day' && compressHolidays && day.holiday
                        ? 0
                        : undefined,
                  }}
                  title={displayDate(day.date)}
                >
                  {showLabel &&
                    (dateFormat && scale !== 'month'
                      ? formatPreferenceDate(day.date, dateFormat, {
                          includeYear: false,
                        })
                      : formatDateOnly(
                          day.date,
                          locale,
                          scale === 'month'
                            ? { month: 'short', year: 'numeric' }
                            : { month: 'numeric', day: 'numeric' },
                        ))}
                </div>
              )
            })}
          </div>
        </div>
        <div
          className={styles.body}
          style={{ height: rowVirtualizer.getTotalSize() }}
        >
          {renderOverlay && (
            <div
              className={styles.featureOverlay}
              style={{ left: paneWidth, width }}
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
            const preview =
              gesturePreview?.id === row.id ? gesturePreview : null
            const previewLeft = preview
              ? Math.max(0, position(preview.start))
              : 0
            const previewRight = preview
              ? Math.min(width, position(addDays(preview.end, 1)))
              : 0
            const selected = selectedIds.includes(row.id)
            return (
              <div
                key={row.id}
                className={styles.row}
                data-selected={selected}
                data-group={row.group}
                data-has-milestones={milestoneRowIds.has(row.id)}
                style={{
                  top: item.start - 40,
                  height: item.size,
                  width: width + paneWidth,
                }}
              >
                <div className={styles.label}>
                  {onSelectionChange && !row.group && (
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
                  )}
                  <div className={styles.labelText}>
                    {row.group ? (
                      <strong title={row.label}>{row.label}</strong>
                    ) : labelColumns && row.labelValues ? (
                      <div className={styles.labelColumns}>
                        {labelColumns.map((column) => (
                          <span
                            key={column.id}
                            title={row.labelValues?.[column.id]}
                          >
                            {onRowClick && column.id === 'name' ? (
                              <button onClick={() => onRowClick(row)}>
                                {row.labelValues?.[column.id]}
                              </button>
                            ) : (
                              row.labelValues?.[column.id]
                            )}
                          </span>
                        ))}
                      </div>
                    ) : onRowClick ? (
                      <button
                        onClick={() => onRowClick?.(row)}
                        title={row.label}
                      >
                        {row.label}
                      </button>
                    ) : (
                      <span title={row.label}>{row.label}</span>
                    )}
                    {preview && (
                      <span className={styles.gestureDates} role="status">
                        {t('datePreview')}: {displayDate(preview.start)} –{' '}
                        {displayDate(preview.end)}
                      </span>
                    )}
                  </div>
                </div>
                <div className={styles.track} style={{ width }}>
                  {axisVirtualizer
                    .getVirtualItems()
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
                  {!row.group && rowStart && rowEnd && right > left && (
                    <div
                      className={styles.bar}
                      data-status={row.status}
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
                            row.disabledReason ?? t('disabledReasons.protected')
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
                        onClick={() => {
                          if (suppressClick.current === row.id) {
                            suppressClick.current = null
                            return
                          }
                          onRowClick?.(row)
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
                            row.disabledReason ?? t('disabledReasons.protected')
                          }
                          onPointerDown={(event) => gesture(event, row, 'end')}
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
                        style={{ left: position(milestone.date) }}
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
  )
}
