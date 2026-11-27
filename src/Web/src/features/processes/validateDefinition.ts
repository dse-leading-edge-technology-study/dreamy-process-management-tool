import type { AttributeValue, FieldDefinition } from '../../shared/api'
import { dateOnly } from '../../shared/lib/dateOnly'

export function validateDefinition(
  value: AttributeValue | undefined,
  definition: FieldDefinition,
): boolean {
  if (value == null || value === '') return !definition.required
  if (definition.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return false
    if (definition.minimum != null && value < definition.minimum) return false
    if (definition.maximum != null && value > definition.maximum) return false
    if (
      definition.precision != null &&
      Number(value.toFixed(definition.precision)) !== value
    )
      return false
  }
  if (definition.type === 'date') {
    if (typeof value !== 'string') return false
    try {
      dateOnly(value)
    } catch {
      return false
    }
  }
  if (
    definition.type === 'select' &&
    definition.options &&
    !definition.options.some((option) => option.code === value)
  )
    return false
  if (
    typeof value === 'string' &&
    definition.maxLength != null &&
    value.length > definition.maxLength
  )
    return false
  return true
}
