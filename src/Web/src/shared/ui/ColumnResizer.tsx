import { useRef, useState } from 'react'
import { useTranslation } from '../i18n'
import { clampColumnWidth } from './columnWidthsContext'
import styles from './ui.module.css'

export interface ColumnResizerProps {
  name: string
  // Width shown to assistive technology.
  width: number
  min: number
  max: number
  // Current rendered width, used as the start of a drag or key press.
  measure: () => number
  describedBy: string
  onPreview: (width: number | null) => void
  onChange: (width: number) => void
  onReset: () => void
}

// Drag or keyboard handle on the right edge of a column header.
export function ColumnResizer({
  name,
  width,
  min,
  max,
  measure,
  describedBy,
  onPreview,
  onChange,
  onReset,
}: ColumnResizerProps) {
  const { t } = useTranslation('common')
  const drag = useRef<{ startX: number; startWidth: number; width?: number }>(
    null,
  )
  const [active, setActive] = useState(false)
  const value = clampColumnWidth(width, min, max)
  return (
    <div
      className={styles.columnResizer}
      role="separator"
      aria-orientation="vertical"
      // Headers that contain this handle name themselves with
      // aria-labelledby so this label does not become part of their name.
      aria-label={t('columnWidthLabel', { name })}
      aria-valuetext={t('columnWidthValue', { name, width: value })}
      aria-describedby={describedBy}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={0}
      data-active={active || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        drag.current = { startX: event.clientX, startWidth: measure() }
      }}
      onPointerMove={(event) => {
        const current = drag.current
        if (!current) return
        const next = clampColumnWidth(
          current.startWidth + event.clientX - current.startX,
          min,
          max,
        )
        if (next === current.width) return
        current.width = next
        setActive(true)
        onPreview(next)
      }}
      onPointerUp={() => {
        const current = drag.current
        drag.current = null
        setActive(false)
        onPreview(null)
        if (current?.width !== undefined) onChange(current.width)
      }}
      onPointerCancel={() => {
        drag.current = null
        setActive(false)
        onPreview(null)
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onReset()
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 50 : 10
        if (event.key === 'ArrowLeft')
          onChange(clampColumnWidth(measure() - step, min, max))
        else if (event.key === 'ArrowRight')
          onChange(clampColumnWidth(measure() + step, min, max))
        else if (event.key === 'Home') onChange(min)
        else if (event.key === 'End') onChange(max)
        else if (event.key === 'Delete' || event.key === 'Backspace') onReset()
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}
