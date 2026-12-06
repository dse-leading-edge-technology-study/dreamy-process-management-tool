import { describe, expect, it } from 'vitest'
import { publishedAttributes } from './attributes'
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
})
