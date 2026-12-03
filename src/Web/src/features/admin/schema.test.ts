import { describe, expect, it } from 'vitest'
import { parseTypedValue, withCurrentLabels } from './schema'

describe('API-defined typed fields', () => {
  it('keeps optional unset values distinct from zero and false', () => {
    expect(parseTypedValue('', { type: 'number' })).toEqual({ value: null })
    expect(parseTypedValue('0', { type: 'number', required: true })).toEqual({
      value: 0,
    })
    expect(
      parseTypedValue('false', { type: 'boolean', required: true }),
    ).toEqual({ value: false })
  })

  it('validates required, precision and configured options without imposing upper limits', () => {
    expect(parseTypedValue('', { type: 'string', required: true }).error).toBe(
      'required',
    )
    expect(
      parseTypedValue('1.234', { type: 'number', precision: 2 }).error,
    ).toBe('precision')
    expect(parseTypedValue('1000000', { type: 'number' })).toEqual({
      value: 1000000,
    })
    expect(
      parseTypedValue('other', { type: 'select', options: [{ value: 'a' }] })
        .error,
    ).toBe('option')
  })

  it('rejects invalid numbers, dates and structured data', () => {
    expect(parseTypedValue('NaN', { type: 'number' }).error).toBe('number')
    expect(parseTypedValue('2026-02-30', { type: 'date' }).error).toBe('date')
    expect(parseTypedValue('{', { type: 'json' }).error).toBe('json')
    expect(parseTypedValue('2026-11-26', { type: 'date' })).toEqual({
      value: '2026-11-26',
    })
  })

  it('retains string identifiers and permits only configured bounds', () => {
    expect(parseTypedValue('0003', { type: 'string' })).toEqual({
      value: '0003',
    })
    expect(parseTypedValue('3', { type: 'number', minimum: 4 }).error).toBe(
      'minimum',
    )
    expect(parseTypedValue('3', { type: 'number', maximum: 2 }).error).toBe(
      'maximum',
    )
    expect(parseTypedValue('ABCD', { type: 'text', maxLength: 3 }).error).toBe(
      'maxLength',
    )
  })
})

describe('saved master schemas', () => {
  it('labels built-in fields with the current definition so the company term applies', () => {
    const field = (id: string, ja: string, en: string) => ({
      id,
      names: { ja, en },
      type: 'text' as const,
      required: false,
      editable: true,
      searchable: true,
      defaultValue: null,
    })
    const saved = [
      { ...field('projectId', '案件', 'Project'), required: true },
      field('note', '備考', 'Note'),
    ]
    expect(
      withCurrentLabels(saved, [field('projectId', '工事', 'Construction')]),
    ).toEqual([
      { ...field('projectId', '工事', 'Construction'), required: true },
      field('note', '備考', 'Note'),
    ])
  })
})
