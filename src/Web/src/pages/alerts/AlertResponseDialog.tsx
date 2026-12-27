import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { alertStatuses as statuses } from '../../shared/api/alertStatuses'
import { useApi } from '../../shared/api'
import type { Alert, AlertResponseChanges, Resource } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ComboBoxField,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  TextAreaField,
} from '../../shared/ui'
import { errorMessage } from '../../features/jobs/errors'
import styles from './alerts.module.css'

type Props = {
  alerts: Alert[]
  batch: boolean
  users: ReadonlyMap<string, string>
  people: readonly Resource[]
  onClose: () => void
  onSaved: () => Promise<void>
}

export function AlertResponseDialog({
  alerts,
  batch: multiple,
  users,
  people,
  onClose,
  onSaved,
}: Props) {
  const api = useApi()
  const { t, i18n } = useTranslation('alerts')
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const display = useDisplayPreferences()
  const [rows, setRows] = useState(alerts)
  const [patch, setPatch] = useState<AlertResponseChanges>({})
  const [invalid, setInvalid] = useState(false)
  const row = rows[0]
  const history = row.responseHistory ?? []
  const projectIds = new Set(rows.map((row) => row.projectId))
  const peopleById = new Map(people.map((person) => [person.id, person]))
  const eligible = [...users].filter(([id]) => {
    const scope = peopleById.get(id)?.projectId
    return !scope || (projectIds.size === 1 && projectIds.has(scope))
  })
  const status =
    patch.status ??
    (multiple ? '' : row.status === 'open' ? 'acknowledged' : row.status)
  const assignee =
    'assigneeId' in patch
      ? (patch.assigneeId ?? 'clear')
      : multiple
        ? 'keep'
        : (row.assigneeId ?? 'clear')
  const changes: AlertResponseChanges = { ...patch }
  if (
    !multiple &&
    status &&
    (status !== row.status || !Object.keys(changes).length)
  )
    changes.status = status
  const submit = useMutation({
    mutationFn: async () => {
      if (!multiple && changes.status && Object.keys(changes).length === 1)
        await api.transitionAlert(row.id, row.version, changes.status)
      else
        await api.updateAlertResponses({
          targets: rows.map(({ id, version }) => ({ id, version })),
          changes,
        })
    },
    onSuccess: onSaved,
    retry: false,
  })
  const reload = useMutation({
    mutationFn: () =>
      Promise.all(rows.map((item) => api.get('alerts', item.id))),
    onSuccess: (current) => {
      setRows(current)
      submit.reset()
    },
    retry: false,
  })
  const pending = submit.isPending || reload.isPending
  const touched = Object.keys(patch).length > 0 || invalid
  const title = multiple ? t('changeMany', { count: rows.length }) : t('change')
  const error = reload.error ?? submit.error
  const personName = (id: string | null | undefined) =>
    id ? (users.get(id) ?? t('unavailable')) : t('unassigned')
  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      dirty={touched}
      pending={pending}
      footer={
        <>
          <Button
            disabled={pending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={onClose}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            pending={submit.isPending}
            disabled={
              invalid || !!error || pending || !Object.keys(changes).length
            }
            disabledReason={t(
              error
                ? 'retry'
                : invalid
                  ? 'invalid'
                  : pending
                    ? 'common:disabledReasons.pending'
                    : 'nothingChanged',
            )}
            onClick={() => submit.mutate()}
          >
            {t('save')}
          </Button>
        </>
      }
    >
      <div className={styles.response}>
        {multiple ? (
          <p>{t('batchHelp', { count: rows.length })}</p>
        ) : (
          <p>{row.subject || row.names[locale] || row.message}</p>
        )}
        {error && (
          <ErrorState
            description={errorMessage(error, t)}
            onRetry={() => reload.mutate()}
          />
        )}
        {reload.isSuccess && <p role="status">{t('reloaded')}</p>}
        <SelectField
          label={t('status')}
          value={status || 'keep'}
          disabled={pending}
          onChange={(value) => {
            const next = { ...patch }
            if (value && value !== 'keep')
              next.status = value as Alert['status']
            else delete next.status
            setPatch(next)
          }}
          options={[
            ...(multiple ? [{ value: 'keep', label: t('keep') }] : []),
            ...statuses.map((value) => ({
              value,
              label: t('states.' + value),
            })),
          ]}
        />
        <ComboBoxField
          label={t('assignee')}
          value={assignee}
          disabled={pending}
          onChange={(value) => {
            if (!value) return
            const next = { ...patch }
            if (value === 'keep') delete next.assigneeId
            else next.assigneeId = value === 'clear' ? null : value
            setPatch(next)
          }}
          options={[
            ...(multiple ? [{ value: 'keep', label: t('keep') }] : []),
            { value: 'clear', label: t('unassigned') },
            ...eligible.map(([value, label]) => ({ value, label })),
            ...(!multiple &&
            row.assigneeId &&
            !eligible.some(([id]) => id === row.assigneeId)
              ? [{ value: row.assigneeId, label: t('unavailable') }]
              : []),
          ]}
        />
        {!multiple && (
          <>
            <Field
              label={t('due')}
              type="date"
              value={('dueDate' in patch ? patch.dueDate : row.dueDate) ?? ''}
              disabled={pending}
              onChange={(value) =>
                setPatch({ ...patch, dueDate: value || null })
              }
              onInvalidChange={setInvalid}
            />
            <TextAreaField
              label={t('note')}
              value={patch.note ?? row.note ?? ''}
              disabled={pending}
              onChange={(note) => setPatch({ ...patch, note })}
            />
            {history.length > 0 && (
              <details className={styles.history}>
                <summary>{t('history', { count: history.length })}</summary>
                <ol>
                  {[...history]
                    .reverse()
                    .map(({ actorName, changedAt, changes }, index) => (
                      <li key={history.length - index}>
                        <strong>{actorName}</strong>{' '}
                        <time dateTime={changedAt}>
                          {display.formatDateTime(changedAt)}
                        </time>
                        {changes.status && (
                          <div>
                            {t('status')} · {t('states.' + changes.status)}
                          </div>
                        )}
                        {'assigneeId' in changes && (
                          <div>
                            {t('assignee')} · {personName(changes.assigneeId)}
                          </div>
                        )}
                        {'dueDate' in changes && (
                          <div>
                            {t('due')} ·{' '}
                            {changes.dueDate
                              ? display.formatDate(changes.dueDate)
                              : '—'}
                          </div>
                        )}
                        {'note' in changes && (
                          <div className={styles.note}>
                            {t('note')} · {changes.note || '—'}
                          </div>
                        )}
                      </li>
                    ))}
                </ol>
              </details>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
