import { SettingsHistory } from '../settings-history/SettingsHistory'
import { useState, type FormEvent } from 'react'
import {
  ApiError,
  useSaveTerminology,
  useTerminology,
  type Terminology,
} from '../../shared/api'
import {
  applyTerminology,
  terminologyLimit,
  useTranslation,
} from '../../shared/i18n'
import { Button, Card, Dialog, ErrorState, Field } from '../../shared/ui'
import styles from './admin.module.css'

// The version travels with the draft so a background refetch cannot make an
// older draft overwrite another administrator's newer term.
type Draft = { version: number; ja: string; en: string; enPlural: string }
const fields = ['ja', 'en', 'enPlural'] as const
// Sample values the administrator may type; they are data, not UI wording.
const exampleTerms = {
  ja: '案件・プロジェクト・工事',
  en: 'Project, Job, Construction',
}

function valid(term: string) {
  const trimmed = term.trim()
  return (
    trimmed.length > 0 &&
    [...trimmed].length <= terminologyLimit &&
    // eslint-disable-next-line no-control-regex
    !/[{}\u0000-\u001f\u007f]/.test(trimmed)
  )
}
function draftOf(terminology: Terminology): Draft {
  return {
    version: terminology.version,
    ja: terminology.ja.project,
    en: terminology.en.project,
    enPlural: terminology.en.projects,
  }
}

export function TerminologySettings({
  canEdit,
  onClose,
}: {
  canEdit: boolean
  onClose?: () => void
}) {
  const { t, i18n } = useTranslation('admin')
  const terminology = useTerminology()
  const save = useSaveTerminology()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [conflict, setConflict] = useState<Terminology | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saved, setSaved] = useState(false)
  const value = draft ?? (terminology.data && draftOf(terminology.data))
  const invalid = t('terminology.invalid', { count: terminologyLimit })
  const failure =
    save.error instanceof ApiError && save.error.problem.status === 422
      ? 'terminology.invalid'
      : 'terminology.error'
  function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setSaved(false)
    setConflict(null)
    if (!canEdit || !value || !fields.every((field) => valid(value[field])))
      return
    const input = value
    save.mutate(
      {
        version: input.version,
        ja: { project: input.ja.trim() },
        en: { project: input.en.trim(), projects: input.enPlural.trim() },
      },
      {
        onSuccess: (next) => {
          applyTerminology(next)
          setDraft(null)
          setSubmitted(false)
          setSaved(true)
        },
        // Keep the administrator's latest input but move it onto the newest
        // version, so saving again deliberately replaces the term in the notice.
        onError: async (error) => {
          if (!(error instanceof ApiError && error.problem.status === 412))
            return
          const latest = (await terminology.refetch()).data
          if (!latest) return
          setDraft((current) => ({
            ...(current ?? input),
            version: latest.version,
          }))
          setConflict(latest)
        },
      },
    )
  }
  const content = terminology.isPending ? (
    <p role="status">{t('loading')}</p>
  ) : terminology.isError || !value ? (
    <ErrorState
      title={t('terminology.loadError')}
      onRetry={() => void terminology.refetch()}
    />
  ) : (
    <Card
      title={t('terminology.title')}
      actions={
        <SettingsHistory target={{ kind: 'terminology', id: 'terminology' }} />
      }
    >
      <form className={styles.form} onSubmit={submit} noValidate>
        <p>{t('terminology.description')}</p>
        <div className={styles.grid}>
          {fields.map((field) => (
            <Field
              key={field}
              label={t(`terminology.${field}`)}
              value={value[field]}
              required
              disabled={!canEdit || save.isPending}
              maxLength={terminologyLimit * 2}
              error={submitted && !valid(value[field]) ? invalid : undefined}
              onChange={(next) => {
                setSaved(false)
                setDraft({ ...value, [field]: next })
              }}
            />
          ))}
        </div>
        <p>
          {t('terminology.examples', {
            examples:
              exampleTerms[i18n.resolvedLanguage === 'en' ? 'en' : 'ja'],
          })}
        </p>
        <div>
          <Button
            type="submit"
            variant="primary"
            pending={save.isPending}
            disabled={!canEdit}
            disabledReason={t('common:disabledReasons.permission')}
          >
            {t('terminology.save')}
          </Button>
        </div>
        {saved && <p role="status">{t('terminology.saved')}</p>}
        {conflict ? (
          <ErrorState
            title={t('terminology.conflict', {
              ja: conflict.ja.project,
              en: conflict.en.project,
            })}
          />
        ) : (
          save.isError && (
            <ErrorState title={t(failure, { count: terminologyLimit })} />
          )
        )}
      </form>
    </Card>
  )
  if (!onClose) return content
  const initial = terminology.data && draftOf(terminology.data)
  return (
    <Dialog
      open
      title={t('terminology.title')}
      onClose={onClose}
      dirty={
        !!draft &&
        (!initial || fields.some((field) => draft[field] !== initial[field]))
      }
      pending={save.isPending}
    >
      {content}
    </Dialog>
  )
}
