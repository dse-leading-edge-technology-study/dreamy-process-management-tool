import { SettingsHistory } from '../../features/settings-history/SettingsHistory'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, Minus } from 'lucide-react'
import {
  ApiError,
  invalidateFresh,
  useApi,
  type ResourceHierarchy,
  type ResourceLevel,
} from '../../shared/api'
import { validLevels } from '../../shared/api/resourceLevels'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  IconButton,
  SelectField,
} from '../../shared/ui'
import styles from '../../features/admin/admin.module.css'

export function HierarchySettings({
  initial,
  onClose,
}: {
  initial: ResourceHierarchy
  onClose: () => void
}) {
  const { t } = useTranslation('admin')
  const api = useApi()
  const client = useQueryClient()
  const [draft, setDraft] = useState(initial)
  const [confirm, setConfirm] = useState(false)
  const save = useMutation({
    mutationFn: () => api.saveResourceHierarchy(draft),
    onSuccess: async () => {
      await invalidateFresh(client, { queryKey: ['workspace'] })
      onClose()
    },
    retry: false,
  })
  const change = (patch: Partial<ResourceHierarchy>) => {
    save.reset()
    setDraft({ ...draft, ...patch })
  }
  const { levels } = draft
  const update = (levels: ResourceLevel[]) => change({ levels })
  const error = save.error instanceof ApiError ? save.error.problem.code : null
  const requiresConfirmation =
    draft.removal === 'promote' &&
    initial.levels.some(
      (old) => !levels.some((level) => old.code === level.code),
    )
  return (
    <Dialog
      open
      title={t('hierarchy.title')}
      onClose={onClose}
      pending={save.isPending}
      dirty={draft !== initial}
      footer={
        <>
          {save.error && (
            <span role="alert">
              {t(
                error === 'resource-level-in-use'
                  ? 'hierarchy.inUse'
                  : error === 'version-conflict'
                    ? 'conflict'
                    : 'error',
              )}
            </span>
          )}
          <Button
            variant="primary"
            pending={save.isPending}
            disabled={!validLevels(levels)}
            disabledReason={t('required')}
            onClick={() =>
              requiresConfirmation ? setConfirm(true) : save.mutate()
            }
          >
            {t('hierarchy.save')}
          </Button>
        </>
      }
    >
      <div>
        <SettingsHistory
          target={{ kind: 'resource-hierarchy', id: 'resource-hierarchy' }}
        />
      </div>
      <fieldset
        className={`${styles.editorFields} ${styles.hierarchyFields}`}
        disabled={save.isPending}
      >
        {levels.map((level, index) => {
          const args = { index: index + 1 }
          return (
            <div key={level.code} className={styles.levelRow}>
              {(['ja', 'en'] as const).map((lang) => (
                <Field
                  key={lang}
                  label={t(
                    lang === 'ja' ? 'hierarchy.levelJa' : 'hierarchy.levelEn',
                    args,
                  )}
                  value={level.names[lang]}
                  required={lang === 'ja'}
                  error={
                    lang === 'ja' && !level.names.ja.trim()
                      ? t('required')
                      : undefined
                  }
                  onChange={(value) =>
                    update(
                      levels.map((item) =>
                        item === level
                          ? {
                              ...level,
                              names: { ...level.names, [lang]: value },
                            }
                          : item,
                      ),
                    )
                  }
                />
              ))}
              {index > 0 ? (
                <IconButton
                  label={t('hierarchy.up', args)}
                  onClick={() => {
                    const next = [...levels]
                    next.splice(index, 1)
                    next.splice(index - 1, 0, level)
                    update(next)
                  }}
                >
                  <ArrowUp size={16} />
                </IconButton>
              ) : (
                <span />
              )}
              <IconButton
                label={t('hierarchy.remove', args)}
                disabled={levels.length === 1}
                disabledReason={t('hierarchy.last')}
                onClick={() => update(levels.filter((item) => item !== level))}
              >
                <Minus size={16} />
              </IconButton>
            </div>
          )
        })}
        <div>
          <Button
            onClick={() =>
              update([
                ...levels,
                {
                  code: `level-${crypto.randomUUID()}`,
                  names: { ja: '', en: '' },
                },
              ])
            }
          >
            {t('hierarchy.addLevel')}
          </Button>
        </div>
        <SelectField
          native
          label={t('hierarchy.removal')}
          value={draft.removal}
          options={['reject', 'promote', 'keep'].map((value) => ({
            value,
            label: t(`hierarchy.${value}`),
          }))}
          onChange={(value) =>
            change({ removal: value as ResourceHierarchy['removal'] })
          }
        />
        <SelectField
          native
          label={t('hierarchy.tree')}
          value={draft.tree}
          options={[
            { value: 'shared', label: t('hierarchy.oneTree') },
            { value: 'separate', label: t('hierarchy.separate') },
          ]}
          onChange={(value) =>
            change({ tree: value as ResourceHierarchy['tree'] })
          }
        />
        <SelectField
          native
          label={t('hierarchy.move')}
          value={draft.move}
          options={[
            { value: 'keep', label: t('hierarchy.keepScope') },
            { value: 'inherit', label: t('hierarchy.inherit') },
          ]}
          onChange={(value) =>
            change({ move: value as ResourceHierarchy['move'] })
          }
        />
      </fieldset>
      <ConfirmDialog
        open={confirm}
        title={t('hierarchy.confirm')}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false)
          save.mutate()
        }}
      >
        {t('hierarchy.impact')}
      </ConfirmDialog>
    </Dialog>
  )
}
