import type { ProcessMetadata, Resource } from '../../shared/api'

// Only decorate the displayed choices. Keep the query cache and the IDs used for saving unchanged.
export function withAssigneeLabels(
  metadata: ProcessMetadata,
  resources: readonly Resource[] | undefined,
): ProcessMetadata {
  if (!resources?.length || !metadata.assignees?.length) return metadata
  const codes = new Map(resources.map((row) => [row.id, row.code]))
  const counts = {
    ja: new Map<string, number>(),
    en: new Map<string, number>(),
  }
  const locales = ['ja', 'en'] as const
  for (const { names } of metadata.assignees) {
    for (const locale of locales) {
      const name = names[locale] || names.ja
      counts[locale].set(name, (counts[locale].get(name) ?? 0) + 1)
    }
  }
  return {
    ...metadata,
    assignees: metadata.assignees.map((person) => {
      const code = codes.get(person.id)
      if (!code) return person
      const label = (locale: 'ja' | 'en') => {
        const name = person.names[locale] || person.names.ja
        return (counts[locale].get(name) ?? 0) > 1 ? `${name} (${code})` : name
      }
      return { ...person, names: { ja: label('ja'), en: label('en') } }
    }),
  }
}
