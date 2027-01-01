import { describe, expect, it } from 'vitest'
import { collidesWithStandardField, publishedAttributes } from './attributes'
import type { FieldDefinition, Master } from './types'

const definition = (
  id: string,
  target?: FieldDefinition['target'],
): FieldDefinition => ({
  id,
  names: { ja: id, en: id },
  type: 'text',
  required: false,
  editable: true,
  searchable: false,
  defaultValue: null,
  target,
})

describe('publishedAttributes', () => {
  it('omits process attributes that duplicate standard process fields', () => {
    const master = {
      kind: 'attribute',
      status: 'published',
      definitions: [
        definition('barColor'),
        definition('progress'),
        definition('quantity'),
        definition('barColor', 'project'),
      ],
    } as Master
    expect(
      publishedAttributes([master], 'process').map((item) => item.id),
    ).toEqual(['quantity'])
    expect(
      publishedAttributes([master], 'project').map((item) => item.id),
    ).toEqual(['barColor'])
  })
  it('omits legacy project attributes that collide with standard fields', () => {
    const master = {
      kind: 'attribute',
      status: 'published',
      definitions: [
        definition('status', 'project'),
        definition('model', 'project'),
      ],
    } as Master
    expect(
      publishedAttributes([master], 'project').map((item) => item.id),
    ).toEqual(['model'])
  })
})

describe('standard field collisions', () => {
  it.each([
    [
      'project',
      'id name names description version updatedAt deletedAt code status customer startDate endDate ownerId memberIds progress progressDisplay risk calendarId tags attributes department orderNumbers productionNumbers',
    ],
    [
      'process',
      'id name names description version updatedAt deletedAt projectId code parentId wbsId order status startDate endDate actualStartDate actualEndDate fixed progress effort unit resourceIds assigneeIds dependencies milestone calendarId attributes source generationKey permissions dependencyLinks iconOverride typeCode defaultBarColor typeId barColor responsibleId dueDate relationships resourceAllocations plannedApportionedEffort aggregated manualProgress progressUnset keyPlans assignees resource type',
    ],
  ] as const)('rejects every standard %s field', (target, fields) => {
    for (const id of fields.split(' ')) {
      expect(collidesWithStandardField(definition(id, target)), id).toBe(true)
    }
  })
  it('uses the selected target and defaults to process', () => {
    expect(collidesWithStandardField(definition('resource'))).toBe(true)
    expect(collidesWithStandardField(definition('resource', 'project'))).toBe(
      false,
    )
    expect(collidesWithStandardField(definition('customer', 'process'))).toBe(
      false,
    )
    expect(collidesWithStandardField(definition('custom', 'project'))).toBe(
      false,
    )
  })
})
