import type {
  AttributeTarget,
  AttributeValue,
  FieldDefinition,
  Master,
} from './types'

export function attributeTarget(definition: FieldDefinition): AttributeTarget {
  return definition.target ?? 'process'
}

/**
 * Process fields the application already edits and shows. An attribute with
 * the same id would appear twice in the editor and pickers (#94), so such
 * definitions are not offered as process attributes.
 */
const standardProcessFields = new Set([
  'name',
  'status',
  'progress',
  'effort',
  'startDate',
  'endDate',
  'dueDate',
  'actualStartDate',
  'actualEndDate',
  'assignees',
  'resource',
  'type',
  'barColor',
  'plannedApportionedEffort',
  'keyPlans',
])

export function collidesWithStandardField(
  definition: FieldDefinition,
): boolean {
  return (
    attributeTarget(definition) === 'process' &&
    standardProcessFields.has(definition.id)
  )
}

export function publishedAttributes(
  masters: readonly Master[],
  target: AttributeTarget,
): FieldDefinition[] {
  return masters
    .filter(
      (master) => master.kind === 'attribute' && master.status === 'published',
    )
    .flatMap((master) => master.definitions ?? [])
    .filter(
      (definition) =>
        attributeTarget(definition) === target &&
        !collidesWithStandardField(definition),
    )
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

// Returns the validation error code of a non-empty attribute value, or null.
export function attributeValueIssue(
  value: AttributeValue,
  definition: FieldDefinition,
): string | null {
  if (
    (definition.type === 'number' && typeof value !== 'number') ||
    (definition.type === 'boolean' && typeof value !== 'boolean') ||
    (['text', 'select', 'date'].includes(definition.type) &&
      typeof value !== 'string')
  )
    return 'invalid-type'
  if (definition.type === 'date' && !validDate(value as string))
    return 'invalid-date'
  if (typeof value === 'number') {
    let issue: string | null = null
    if (definition.minimum !== undefined && value < definition.minimum)
      issue = 'below-minimum'
    if (definition.maximum !== undefined && value > definition.maximum)
      issue = 'above-maximum'
    if (
      definition.precision !== undefined &&
      Math.abs(
        value * 10 ** definition.precision -
          Math.round(value * 10 ** definition.precision),
      ) > 1e-7
    )
      issue = 'invalid-precision'
    return issue
  }
  if (typeof value === 'string') {
    let issue: string | null = null
    if (
      definition.maxLength !== undefined &&
      [...value].length > definition.maxLength
    )
      issue = 'too-long'
    if (
      definition.type === 'select' &&
      !definition.options?.some((option) => option.code === value)
    )
      issue = 'invalid-option'
    return issue
  }
  return null
}

// Values copied from a project into a newly created process. Only project
// attributes that allow copying and have a matching process attribute (same ID
// and type) and pass that process attribute's checks are copied; later project edits are not propagated.
export function inheritedProcessAttributes(
  projectAttributes: Readonly<Record<string, AttributeValue>>,
  projectDefinitions: readonly FieldDefinition[],
  processDefinitions: readonly FieldDefinition[],
): Record<string, AttributeValue> {
  const inherited: Record<string, AttributeValue> = {}
  for (const definition of projectDefinitions) {
    if (definition.copyToProcess === false || definition.active === false)
      continue
    const value = projectAttributes[definition.id]
    if (value === null || value === undefined || value === '') continue
    const target = processDefinitions.find(
      (candidate) =>
        candidate.id === definition.id && candidate.active !== false,
    )
    if (
      target?.type === definition.type &&
      attributeValueIssue(value, target) === null
    )
      inherited[definition.id] = value
  }
  return inherited
}

// Fills inherited values only where the process value is missing or empty, so
// payloads that send empty defaults for every attribute still receive copies.
export function withInheritedAttributes(
  inherited: Readonly<Record<string, AttributeValue>>,
  attributes: Readonly<Record<string, AttributeValue>> = {},
): Record<string, AttributeValue> {
  const merged = { ...attributes }
  for (const [key, value] of Object.entries(inherited)) {
    const current = merged[key]
    if (current === null || current === undefined || current === '')
      merged[key] = value
  }
  return merged
}
