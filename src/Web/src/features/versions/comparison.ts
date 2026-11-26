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
export function flattenDiffs(diffs: readonly ChangeDiff[]): FieldDiff[] {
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
            entityName: (() => {
              const entity = diff.after ?? diff.before
              return entity &&
                'name' in entity &&
                typeof entity.name === 'string'
                ? entity.name
                : null
            })(),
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
