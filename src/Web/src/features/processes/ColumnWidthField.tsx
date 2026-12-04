import { useState } from 'react'
import { clampColumnWidth, Field, maxColumnWidth } from '../../shared/ui'

// Saves the typed width only when it is committed (Enter or leaving the field),
// within the range the table's resize handle allows.
export function ColumnWidthField({
  label,
  value,
  min,
  onCommit,
}: {
  label: string
  value: number
  min: number
  onCommit: (width: number) => void
}) {
  const [text, setText] = useState<string | null>(null)
  const commit = () => {
    if (text === null) return
    setText(null)
    const number = Number(text)
    if (!text.trim() || !Number.isFinite(number)) return
    const width = clampColumnWidth(number, min, maxColumnWidth)
    if (width !== value) onCommit(width)
  }
  return (
    <Field
      label={label}
      type="number"
      min={min}
      max={maxColumnWidth}
      value={text ?? String(value)}
      onChange={setText}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        commit()
      }}
    />
  )
}
