import { describe, expect, it } from 'vitest'
import { flattenDiffs } from './comparison'
import type { ChangeDiff } from '../../shared/api'

describe('version field comparison', () => {
  it('preserves unset versus zero, nested attributes and added fields without changing snapshots', () => {
    const diffs = [
      {
        resource: 'processes',
        entityId: 'p',
        before: {
          id: 'p',
          version: 1,
          updatedAt: 'a',
          effort: null,
          attributes: { count: null },
        },
        after: {
          id: 'p',
          version: 2,
          updatedAt: 'b',
          effort: 0,
          attributes: { count: 0, code: '00001' },
        },
      },
    ] as unknown as ChangeDiff[]
    const original = JSON.stringify(diffs)
    const rows = flattenDiffs(diffs)
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'effort', before: null, after: 0 }),
        expect.objectContaining({
          field: 'attributes.count',
          before: null,
          after: 0,
        }),
        expect.objectContaining({
          field: 'attributes.code',
          before: undefined,
          after: '00001',
        }),
      ]),
    )
    expect(JSON.stringify(diffs)).toBe(original)
  })
  it('distinguishes added and removed items and keeps dependency and resource arrays', () => {
    const diffs = [
      {
        resource: 'processes',
        entityId: 'new',
        before: null,
        after: {
          id: 'new',
          version: 1,
          updatedAt: 'a',
          dependencies: ['00001'],
          resourceIds: [],
        },
      },
      {
        resource: 'processes',
        entityId: 'old',
        before: { id: 'old', version: 1, updatedAt: 'a', effort: 0 },
        after: null,
      },
    ] as unknown as ChangeDiff[]
    expect(flattenDiffs(diffs)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityId: 'new',
          field: 'dependencies',
          after: ['00001'],
          kind: 'added',
        }),
        expect.objectContaining({
          entityId: 'old',
          field: 'effort',
          before: 0,
          after: undefined,
          kind: 'removed',
        }),
      ]),
    )
  })
})
