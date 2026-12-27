import type { AttributeValue } from '../../shared/api'
import type { EditForm } from './ProcessEditor'

type Value = AttributeValue | string[] | undefined
export interface EditDifference {
  field: keyof EditForm
  attribute?: string
  key: string
  original: Value
  current: Value
  edited: Value
  conflict: boolean
}

export function compareEdits(
  base: EditForm,
  latest: EditForm,
  draft: EditForm,
) {
  const differences: EditDifference[] = []
  function add(
    field: keyof EditForm,
    original: Value,
    current: Value,
    edited: Value,
    attribute?: string,
  ) {
    const mine = JSON.stringify(original) !== JSON.stringify(edited)
    const theirs = JSON.stringify(original) !== JSON.stringify(current)
    if (mine || theirs)
      differences.push({
        field,
        attribute,
        key: attribute ? 'attributes.' + attribute : field,
        original,
        current,
        edited,
        conflict:
          mine && theirs && JSON.stringify(current) !== JSON.stringify(edited),
      })
  }
  for (const field of Object.keys(base) as (keyof EditForm)[]) {
    if (field === 'attributes') {
      for (const key of new Set([
        ...Object.keys(base.attributes),
        ...Object.keys(latest.attributes),
        ...Object.keys(draft.attributes),
      ]))
        add(
          field,
          base.attributes[key],
          latest.attributes[key],
          draft.attributes[key],
          key,
        )
    } else add(field, base[field], latest[field], draft[field])
  }
  return differences
}
