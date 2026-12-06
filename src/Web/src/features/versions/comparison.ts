import type { ChangeDiff, ResourceName } from '../../shared/api'

export interface FieldDiff {
  id: string
  resource: ResourceName
  entityId: string
  entityName: string | null
  field: string
  before: unknown
  after: unknown
  kind: 'added' | 'removed' | 'changed'
}
function fields(
  value: unknown,
  prefix = '',
  output: Record<string, unknown> = {},
) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (!prefix && ['id', 'version', 'updatedAt'].includes(key)) continue
      fields(child, prefix ? `${prefix}.${key}` : key, output)
    }
  } else output[prefix] = value
  return output
}
function entityName(entity: unknown, locale: 'ja' | 'en') {
  if (!entity || typeof entity !== 'object') return null
  if ('name' in entity && typeof entity.name === 'string') return entity.name
  // Masters and other localized entities keep their names per language.
  if ('names' in entity && entity.names && typeof entity.names === 'object') {
    const names = entity.names as Partial<Record<'ja' | 'en', unknown>>
    const name = names[locale] || names.ja
    if (typeof name === 'string' && name) return name
  }
  return null
}
export function flattenDiffs(
  diffs: readonly ChangeDiff[],
  locale: 'ja' | 'en' = 'ja',
): FieldDiff[] {
  return diffs.flatMap((diff) => {
    const before = diff.before ? fields(diff.before) : {}
    const after = diff.after ? fields(diff.after) : {}
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .sort()
      .flatMap((field) => {
        if (JSON.stringify(before[field]) === JSON.stringify(after[field]))
          return []
        return [
          {
            id: `${diff.resource}:${diff.entityId}:${field}`,
            resource: diff.resource,
            entityId: diff.entityId,
            entityName: entityName(diff.after ?? diff.before, locale),
            field,
            before: before[field],
            after: after[field],
            kind:
              diff.before === null
                ? ('added' as const)
                : diff.after === null
                  ? ('removed' as const)
                  : ('changed' as const),
          },
        ]
      })
  })
}
