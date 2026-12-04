import type { AttributeValue, FieldDefinition, Locale } from '../../shared/api'

export interface AttributeFormat {
  locale: Locale
  formatNumber: (value: number) => string
  formatDate: (value: string) => string
  booleanLabel: (value: boolean) => string
}

export function formatAttributeValue(
  value: AttributeValue | undefined,
  definition: FieldDefinition | undefined,
  format: AttributeFormat,
): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return format.booleanLabel(value)
  if (typeof value === 'number') return format.formatNumber(value)
  if (definition?.type === 'select') {
    const option = definition.options?.find((option) => option.code === value)
    return option ? option.names[format.locale] || option.names.ja : value
  }
  if (definition?.type === 'date') return format.formatDate(value)
  return value
}

// Sort key that keeps numbers numeric and orders select values by label.
export function attributeSortValue(
  value: AttributeValue | undefined,
  definition: FieldDefinition | undefined,
  locale: Locale,
): string | number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (definition?.type === 'select') {
    const option = definition.options?.find((option) => option.code === value)
    return option ? option.names[locale] || option.names.ja : value
  }
  return value
}
