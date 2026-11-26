import { useQuery } from '@tanstack/react-query'
import { useApi } from '../../shared/api'
import type { ChangeDiff, FieldDefinition } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'

export function useFieldLabel(
  projectId: string,
  diffs: readonly ChangeDiff[] = [],
) {
  const api = useApi()
  const { t, i18n } = useTranslation('approvals')
  const metadata = useQuery({
    queryKey: ['workspace', 'process-metadata', projectId],
    queryFn: () => api.getProcessMetadata(projectId),
    enabled: Boolean(projectId),
  })
  return (field: string) => {
    const fieldId = field.replace(/^(attributes|values|draftValues)\./, '')
    for (const diff of diffs) {
      for (const entity of [diff.after, diff.before]) {
        if (!entity) continue
        for (const key of [
          'schema',
          'definitions',
          'inputDefinitions',
        ] as const) {
          if (!(key in entity)) continue
          const definitions = (
            entity as unknown as Partial<Record<typeof key, FieldDefinition[]>>
          )[key]
          const definition = definitions?.find((item) => item.id === fieldId)
          if (definition)
            return (
              definition.names[i18n.language === 'en' ? 'en' : 'ja'] ||
              definition.names.ja
            )
        }
      }
    }
    if (field.startsWith('attributes.')) {
      const attribute = metadata.data?.attributes.find(
        (item) => item.id === field.slice('attributes.'.length),
      )
      if (attribute)
        return (
          attribute.names[i18n.language === 'en' ? 'en' : 'ja'] ||
          attribute.names.ja
        )
    }
    return t(`fields.${field}`, {
      defaultValue: t(`fields.${field.split('.')[0]}`, {
        defaultValue: t('field'),
      }),
    })
  }
}
