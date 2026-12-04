import type {
  AttributeTarget,
  AttributeValue,
  FieldDefinition,
  Master,
} from './types'

export function attributeTarget(definition: FieldDefinition): AttributeTarget {
  return definition.target ?? 'process'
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
    .filter((definition) => attributeTarget(definition) === target)
}

// Values copied from a project into a newly created process. Only project
// attributes that allow copying and have a matching process attribute (same ID
// and type) are copied; later project edits are not propagated.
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
    if (target?.type === definition.type) inherited[definition.id] = value
  }
  return inherited
}
