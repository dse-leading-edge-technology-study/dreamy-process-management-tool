import type { FieldDefinition } from '../../shared/api'

export function getOptionalColumns(attributes: FieldDefinition[]) {
  return [
    ...[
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
    ].map((id) => ({
      id,
      names: undefined as FieldDefinition['names'] | undefined,
    })),
    ...attributes
      .filter((attribute) => attribute.active !== false)
      .map((attribute) => ({
        id: `attributes.${attribute.id}`,
        names: attribute.names,
      })),
  ]
}
