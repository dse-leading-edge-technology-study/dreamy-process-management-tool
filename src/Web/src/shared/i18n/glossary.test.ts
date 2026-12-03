import { describe, expect, it } from 'vitest'
import '../../app/router'
import { i18n } from './index'
import { glossary } from './glossary'

function strings(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, child]) =>
      strings(child, path ? `${path}.${key}` : key),
    )
  return []
}
function messages(language: 'ja' | 'en') {
  const bundles = i18n.store.data[language] ?? {}
  return Object.entries(bundles).flatMap(([namespace, bundle]) =>
    strings(bundle, `${namespace}:`),
  )
}

describe('term table', () => {
  it('lists the configurable project term with its default values', () => {
    expect(glossary.find((entry) => entry.id === 'project')).toMatchObject({
      ja: '{{project}}',
      en: '{{Project}}',
    })
  })
  it.each(['ja', 'en'] as const)(
    'keeps %s message files free of terms outside the term table',
    (language) => {
      const violations = messages(language).flatMap(([key, text]) => {
        const literal = text.replace(/\{\{[^}]*\}\}/g, '')
        return glossary.flatMap((entry) =>
          entry.avoid[language]
            .filter((word) =>
              typeof word === 'string'
                ? literal.includes(word)
                : word.test(literal),
            )
            .map((word) => `${key} "${text}" uses ${String(word)}`),
        )
      })
      expect(violations).toEqual([])
    },
  )
})
