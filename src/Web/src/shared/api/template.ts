import type { AttributeValue, LocalizedName, Master } from './types'
import { problem } from './errors'

export interface TemplateNode {
  path: string
  templateId: string
  templateVersion: number
  names: LocalizedName
  duration: number
  parentIndex: number | null
  referenceIndex: number | null
  attributes: Record<string, AttributeValue>
}

export function expandTemplate(
  root: Master,
  inputs: Record<string, AttributeValue>,
  templates: Master[],
): TemplateNode[] {
  const nodes: TemplateNode[] = []
  const active = new Set<string>()
  const visit = (
    template: Master,
    values: Record<string, AttributeValue>,
    path: string,
    parentIndex: number | null,
    referenceIndex: number | null,
    depth: number,
  ) => {
    if (active.has(template.id)) throw problem(422, 'template-cycle')
    if (template.status !== 'published' || template.deletedAt)
      throw problem(422, 'unpublished-template')
    if (
      typeof root.values.maxDepth === 'number' &&
      depth > root.values.maxDepth
    )
      throw problem(422, 'generation-depth-exceeded')
    const duration = template.values.duration
    if (
      typeof duration !== 'number' ||
      !Number.isInteger(duration) ||
      duration < 1
    )
      throw problem(422, 'invalid-template')
    for (const field of template.inputDefinitions ?? []) {
      const value = values[field.id]
      if (
        field.required &&
        (value === undefined || value === null || value === '')
      )
        throw problem(422, 'validation-failed', { [field.id]: ['required'] })
      if (
        value !== undefined &&
        value !== null &&
        ((field.type === 'number' &&
          (typeof value !== 'number' || !Number.isFinite(value))) ||
          (field.type === 'boolean' && typeof value !== 'boolean') ||
          (['text', 'date', 'select'].includes(field.type) &&
            typeof value !== 'string'))
      )
        throw problem(422, 'invalid-field-mapping')
    }
    const index = nodes.length
    nodes.push({
      path,
      templateId: template.id,
      templateVersion: template.version,
      names: template.names,
      duration,
      parentIndex,
      referenceIndex,
      attributes: values,
    })
    active.add(template.id)
    for (const child of template.children ?? []) {
      const target = templates.find(
        (template) => template.id === child.templateId,
      )
      if (!target || target.kind !== 'template') throw problem(404, 'not-found')
      const mapped = Object.fromEntries(
        (target.inputDefinitions ?? []).map((field) => [
          field.id,
          field.defaultValue,
        ]),
      )
      if (child.sourceField && child.targetField)
        mapped[child.targetField] = values[child.sourceField] ?? null
      if (child.quantity !== null) {
        if (!target.inputDefinitions?.some((field) => field.id === 'quantity'))
          throw problem(422, 'invalid-field-mapping')
        mapped.quantity = child.quantity
      }
      visit(
        target,
        mapped,
        `${path}/${child.id}`,
        child.relationship === 'child' ? index : null,
        child.relationship === 'reference' ? index : null,
        depth + 1,
      )
    }
    active.delete(template.id)
  }
  visit(root, inputs, 'root', null, null, 0)
  return nodes
}
