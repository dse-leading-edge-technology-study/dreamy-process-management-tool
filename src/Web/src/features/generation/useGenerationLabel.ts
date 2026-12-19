import type { LocalizedName } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'

// Generation conditions include standard inputs as well as template fields.
// Their order and labels can differ, so resolve each by its stored key.
export function useGenerationLabel() {
  const { t, i18n } = useTranslation('generation')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  return (key: string, names?: LocalizedName): string | undefined => {
    const label = names?.[language] || names?.ja
    switch (key) {
      case 'machineType':
        return t('templateField', { name: label || t('machineType') })
      case 'orderNumber':
        return t('order')
      case 'productionNumber':
        return t('production')
      case 'typeCode':
        return t('type')
      case 'templateId':
        return t('template')
      case 'templateVersion':
        return t('version')
      case 'model':
      case 'modelType':
      case 'factory':
      case 'productionType':
      case 'costCode':
      case 'length':
      case 'quantity':
      case 'baseEffort':
      case 'multiplier':
        return t(key)
      default:
        return label
    }
  }
}
