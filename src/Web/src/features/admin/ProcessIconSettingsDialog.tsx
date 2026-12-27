import { SettingsHistory } from '../settings-history/SettingsHistory'
import { useState } from 'react'
import {
  ApiError,
  useProcessIcons,
  useSaveProcessIcons,
  type ProcessIconSettings,
} from '../../shared/api'
import { defaultProcessTypeColor } from '../../shared/api/processIcons'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  CheckboxField,
  Dialog,
  ErrorState,
  Field,
  SelectField,
} from '../../shared/ui'
import { ProcessIconField } from '../processes/ProcessIcon'
import styles from './admin.module.css'

const colorModes = ['type', 'gray', 'icon'] as const

export function ProcessIconSettingsDialog({
  onClose,
}: {
  onClose: () => void
}) {
  const { t } = useTranslation('admin')
  const icons = useProcessIcons()
  const save = useSaveProcessIcons()
  const [draft, setDraft] = useState<ProcessIconSettings>()
  const [id, setId] = useState('square')
  const value = draft ?? icons.data?.settings
  const conflict =
    save.error instanceof ApiError && save.error.problem.status === 412
  function change(patch: Partial<ProcessIconSettings>) {
    if (value) setDraft({ ...value, ...patch })
  }
  return (
    <Dialog
      open
      title={t('icons.title')}
      onClose={onClose}
      dirty={!!draft}
      pending={save.isPending}
      footer={
        value && (
          <Button
            variant="primary"
            pending={save.isPending}
            disabled={!draft || conflict}
            disabledReason={
              conflict
                ? t('icons.conflict')
                : t('common:disabledReasons.unchanged')
            }
            onClick={() => draft && save.mutate(draft, { onSuccess: onClose })}
          >
            {t('icons.save')}
          </Button>
        )
      }
    >
      <div>
        <SettingsHistory
          target={{ kind: 'process-icons', id: 'process-icons' }}
        />
      </div>
      {icons.isPending && <p role="status">{t('loading')}</p>}
      {icons.isError && <ErrorState onRetry={() => void icons.refetch()} />}
      {value && (
        <div className={styles.form}>
          <p>{t('icons.scope')}</p>
          <CheckboxField
            label={t('icons.allowOverrides')}
            checked={value.allowOverrides}
            disabled={save.isPending}
            onChange={(allowOverrides) => change({ allowOverrides })}
          />
          <SelectField
            native
            label={t('icons.colorMode')}
            value={value.colorMode}
            disabled={save.isPending}
            options={colorModes.map((mode) => ({
              value: mode,
              label: t(`icons.${mode}`),
            }))}
            onChange={(mode) =>
              change({ colorMode: mode as ProcessIconSettings['colorMode'] })
            }
          />
          {value.colorMode === 'icon' && (
            <fieldset>
              <legend>{t('icons.icon')}</legend>
              <div className={styles.grid}>
                <ProcessIconField
                  label={t('icons.shape')}
                  value={id}
                  onChange={setId}
                  colors={value.colors}
                  disabled={save.isPending}
                />
                <Field
                  type="color"
                  label={t('icons.color')}
                  value={value.colors[id] ?? defaultProcessTypeColor}
                  disabled={save.isPending}
                  onChange={(color) =>
                    change({ colors: { ...value.colors, [id]: color } })
                  }
                />
              </div>
              {value.colors[id] ? (
                <Button
                  disabled={save.isPending}
                  disabledReason={t('common:disabledReasons.pending')}
                  onClick={() => {
                    const colors = { ...value.colors }
                    delete colors[id]
                    change({ colors })
                  }}
                >
                  {t('icons.reset')}
                </Button>
              ) : (
                <p className={styles.hint}>{t('icons.inherit')}</p>
              )}
            </fieldset>
          )}
          {save.isError && (
            <ErrorState
              title={t(conflict ? 'icons.conflict' : 'icons.failed')}
            />
          )}
        </div>
      )}
    </Dialog>
  )
}
