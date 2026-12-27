import type { AttributeValue, FieldDefinition } from '../../shared/api'

export interface ValueForm {
  values: Record<string, string>
}
/**
 * Saved schemas snapshot the built-in field definitions, so their labels would
 * keep an old company term. Built-in fields take the current labels; other
 * saved properties and fields stay as stored.
 */
export function withCurrentLabels(
  saved: readonly FieldDefinition[],
  current: readonly FieldDefinition[],
): FieldDefinition[] {
  const labels = new Map(current.map((field) => [field.id, field.names]))
  const missingAuditFields = current.filter(
    (field) =>
      ['auditRetentionYears', 'auditMasterManagers'].includes(field.id) &&
      !saved.some((prior) => prior.id === field.id),
  )
  return [...saved, ...missingAuditFields].map((field) => {
    const names = labels.get(field.id)
    return names ? { ...field, names } : field
  })
}
export function fieldKey(id: string): string {
  return Array.from(id)
    .map((character) => character.codePointAt(0)!.toString(16))
    .join('-')
}
export function fieldStrings(
  values: Record<string, AttributeValue>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      fieldKey(key),
      value === null ? '' : String(value),
    ]),
  )
}
export function fieldInputs(
  fields: readonly FieldDefinition[],
  strings: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [field.id, strings[fieldKey(field.id)] ?? '']),
  )
}
export function typedValues(
  fields: readonly FieldDefinition[],
  strings: Record<string, string>,
): Record<string, AttributeValue> {
  return Object.fromEntries(
    fields
      .filter((field) => field.active !== false)
      .map((field) => {
        const parsed = parseTypedValue(strings[fieldKey(field.id)] ?? '', field)
        if (parsed.value === undefined)
          throw new Error(`${field.id}: ${parsed.error}`)
        return [field.id, parsed.value]
      }),
  )
}

export interface TypedConstraint {
  type: 'text' | 'string' | 'number' | 'boolean' | 'date' | 'select' | 'json'
  required?: boolean
  precision?: number
  minimum?: number
  maximum?: number
  maxLength?: number
  options?: readonly { value?: string; code?: string }[]
}
export type ParsedValue =
  { value: AttributeValue; error?: never } | { value?: never; error: string }

export function parseTypedValue(
  input: string,
  field: TypedConstraint,
): ParsedValue {
  if (input === '')
    return field.required ? { error: 'required' } : { value: null }
  if (field.maxLength !== undefined && input.length > field.maxLength)
    return { error: 'maxLength' }
  if (field.type === 'number') {
    const value = Number(input)
    if (!Number.isFinite(value) || !input.trim()) return { error: 'number' }
    if (field.minimum !== undefined && value < field.minimum)
      return { error: 'minimum' }
    if (field.maximum !== undefined && value > field.maximum)
      return { error: 'maximum' }
    if (field.precision !== undefined) {
      const [coefficient, exponent = '0'] = input.toLowerCase().split('e')
      const digits = Math.max(
        0,
        (coefficient.split('.')[1]?.length ?? 0) - Number(exponent),
      )
      if (digits > field.precision) return { error: 'precision' }
    }
    return { value }
  }
  if (field.type === 'boolean') {
    if (input !== 'true' && input !== 'false') return { error: 'boolean' }
    return { value: input === 'true' }
  }
  if (field.type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return { error: 'date' }
    const date = new Date(`${input}T00:00:00Z`)
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== input
    )
      return { error: 'date' }
  }
  if (
    field.type === 'select' &&
    !field.options?.some((option) => (option.code ?? option.value) === input)
  )
    return { error: 'option' }
  if (field.type === 'json') {
    try {
      JSON.parse(input)
    } catch {
      return { error: 'json' }
    }
  }
  return { value: input }
}
