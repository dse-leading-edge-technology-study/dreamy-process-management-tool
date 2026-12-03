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
import { Button, Card, ErrorState, Field } from '../../shared/ui'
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

export function TerminologySettings({ canEdit }: { canEdit: boolean }) {
  const { t, i18n } = useTranslation('admin')
  const terminology = useTerminology()
  const save = useSaveTerminology()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saved, setSaved] = useState(false)
  if (terminology.isPending) return <p role="status">{t('loading')}</p>
  if (terminology.isError)
    return (
      <ErrorState
        title={t('terminology.loadError')}
        onRetry={() => void terminology.refetch()}
      />
    )
  const value = draft ?? draftOf(terminology.data)
  const invalid = t('terminology.invalid', { count: terminologyLimit })
  const failure =
    save.error instanceof ApiError && save.error.problem.status === 412
      ? 'terminology.conflict'
      : save.error instanceof ApiError && save.error.problem.status === 422
        ? 'terminology.invalid'
        : 'terminology.error'
  function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    setSaved(false)
    if (!canEdit || !fields.every((field) => valid(value[field]))) return
    save.mutate(
      {
        version: value.version,
        ja: { project: value.ja.trim() },
        en: { project: value.en.trim(), projects: value.enPlural.trim() },
      },
      {
        onSuccess: (next) => {
          applyTerminology(next)
          setDraft(null)
          setSubmitted(false)
          setSaved(true)
        },
      },
    )
  }
  return (
    <Card title={t('terminology.title')}>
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
        {save.isError && (
          <ErrorState title={t(failure, { count: terminologyLimit })} />
        )}
      </form>
    </Card>
  )
}
