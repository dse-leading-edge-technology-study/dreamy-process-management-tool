import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ApiError,
  useApi,
  useSession,
  type LocalizedName,
} from '../../shared/api'
import {
  mayReadHistory,
  type SettingEvent,
  type SettingTarget,
  type SettingField,
} from '../../shared/api/settingsHistory'
import { calendarFieldLabel } from '../admin/calendarFieldLabel'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { toDateOnly } from '../../shared/lib/dateOnly'
import {
  Button,
  DataTable,
  Dialog,
  ErrorState,
  Field,
  SelectField,
  Toolbar,
} from '../../shared/ui'
import { downloadFile } from '../documents/exports'
import { namespace } from './messages'
import { historyWorkbook } from './historyWorkbook'
import styles from './history.module.css'

export function SettingsHistory({ target }: { target?: SettingTarget }) {
  const { t } = useTranslation(namespace)
  const session = useSession()
  const [open, setOpen] = useState(false)
  const user = session.data?.user
  if (!user || !mayReadHistory(user)) return null
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        {t(target ? 'specific' : 'title')}
      </Button>
      {open && (
        <HistoryDialog
          target={target}
          viewerId={user.id}
          close={() => setOpen(false)}
        />
      )}
    </>
  )
}

const pageSize = 10

function HistoryDialog({
  target,
  viewerId,
  close,
}: {
  target?: SettingTarget
  viewerId: string
  close: () => void
}) {
  const api = useApi()
  const { t, i18n } = useTranslation(namespace)
  const display = useDisplayPreferences()
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const localized = (names?: LocalizedName) => names?.[locale] || names?.ja
  const history = useQuery({
    queryKey: ['workspace', 'settings-history', viewerId],
    queryFn: ({ signal }) => api.getSettingsHistory(signal),
    retry: false,
    refetchOnMount: 'always',
    gcTime: 0,
  })
  const definitions = useQuery({
    queryKey: ['workspace', 'master-definitions'],
    queryFn: () => api.getMasterDefinitions(),
    retry: false,
  })
  const [actor, setActor] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [invalidStart, setInvalidStart] = useState(false)
  const [invalidEnd, setInvalidEnd] = useState(false)
  const [kind, setKind] = useState('all')
  const [page, setPage] = useState(0)
  const invalid =
    invalidStart || invalidEnd || Boolean(start && end && start > end)
  const matches = (event: SettingEvent) => {
    if (invalid) return false
    if (
      target &&
      (event.target.kind !== target.kind || event.target.id !== target.id)
    )
      return false
    if (kind !== 'all' && event.target.kind !== kind) return false
    if (
      !event.actorName
        .toLocaleLowerCase()
        .includes(actor.trim().toLocaleLowerCase())
    )
      return false
    const day = toDateOnly(new Date(event.occurredAt), display.timeZone)
    return (!start || day >= start) && (!end || day <= end)
  }
  const kindName = (kind: string) =>
    localized(definitions.data?.find((item) => item.kind === kind)?.names) ??
    t('kinds.' + kind, { defaultValue: t('target') })
  const targetName = (event: SettingEvent) =>
    [localized(event.names), event.code].filter(Boolean).join(' · ') ||
    kindName(event.target.kind)
  const fieldName = (change: SettingField) => {
    if (change.label) return localized(change.label)
    const [group, index, ...rest] = change.field.split('.')
    if (group === 'calendarDetails')
      return calendarFieldLabel(change.field, t, display.formatDate)
    if (group === 'names')
      return t('approvals:fields.' + change.field, {
        defaultValue: t('approvals:fields.name'),
      })
    const primary =
      t('fields.' + change.field, { defaultValue: '' }) ||
      t('fields.' + group, {
        defaultValue: t('approvals:fields.' + group, { defaultValue: group }),
      })
    if (!index || ['names', 'en', 'ja'].includes(group)) return primary
    const position = /^\d+$/.test(index) ? String(Number(index) + 1) : index
    const child = rest.length
      ? t('approvals:fields.' + rest.join('.'), {
          defaultValue: rest.join(' '),
        })
      : ''
    return [primary, position, child].filter(Boolean).join(' ')
  }
  const format = (field: SettingField, side: 'before' | 'after') => {
    const value = field[side]
    if (value === null || value === '') return t('unset')
    if (field.field === 'calendarDetails.importHolidays')
      return t(value ? 'admin:days.include' : 'admin:days.skip')
    if (field.field.startsWith('workingWeekdays.'))
      return t('admin:weekdaysNames.' + value)
    if (typeof value === 'boolean') return t(value ? 'yes' : 'no')
    if (typeof value === 'number') return display.formatNumber(value)
    const label = localized(
      side === 'before' ? field.beforeName : field.afterName,
    )
    if (label) return label
    if (/^calendarDetails\.leave\.\d+\.resourceId$/.test(field.field))
      return t('admin:days.unavailable')
    if (
      field.field.startsWith('holidays.') ||
      field.field.startsWith('calendarDetails.workingDates.') ||
      /^calendarDetails\.leave\.\d+\.date$/.test(field.field)
    )
      return display.formatDate(value)
    if (
      ['status', 'tree', 'move', 'removal', 'colorMode'].includes(field.field)
    )
      return t('labels.' + value, { defaultValue: value })
    return value
  }
  const items = history.data?.filter(matches) ?? []
  const pages = Math.ceil(items.length / pageSize)
  const current = Math.min(page, Math.max(pages - 1, 0))
  const rows = items.slice(current * pageSize, (current + 1) * pageSize)
  const excel = useMutation({
    mutationFn: async () => {
      // Recheck access before creating the user-local file, including after a policy change.
      const latest = await history.refetch({ throwOnError: true })
      const events = (latest.data ?? []).filter(matches)
      if (!events.length) return
      const file = await historyWorkbook(
        [
          'time',
          'actor',
          'kind',
          'target',
          'action',
          'field',
          'before',
          'after',
        ].map((key) => t(key)),
        events.flatMap((event) => {
          const common = [
            display.formatDateTime(event.occurredAt),
            event.actorName,
            kindName(event.target.kind),
            targetName(event),
            t('actions.' + event.action),
          ]
          return event.fields.length
            ? event.fields.map((field) => [
                ...common,
                fieldName(field) ?? '',
                format(field, 'before'),
                format(field, 'after'),
              ])
            : [[...common, '', '', '']]
        }),
      )
      downloadFile(file)
    },
    retry: false,
  })
  const forbidden =
    history.error instanceof ApiError && history.error.problem.status === 403
  const busy = history.isFetching || excel.isPending
  return (
    <Dialog
      open
      title={t(target ? 'specific' : 'title')}
      onClose={close}
      pending={excel.isPending}
      footer={
        <>
          <Button
            disabled={busy}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={() => {
              excel.reset()
              void history.refetch()
            }}
          >
            {t('common:refresh')}
          </Button>
          <Button
            variant="primary"
            pending={excel.isPending}
            disabled={busy || !items.length || Boolean(history.error)}
            disabledReason={t(
              busy ? 'common:disabledReasons.pending' : 'noExport',
            )}
            onClick={() => excel.mutate()}
          >
            {t('export')}
          </Button>
        </>
      }
    >
      <div className={styles.filters}>
        <Field
          type="date"
          label={t('start')}
          value={start}
          onChange={(value) => {
            setStart(value)
            setPage(0)
          }}
          onInvalidChange={setInvalidStart}
          disabled={excel.isPending}
        />
        <Field
          type="date"
          label={t('end')}
          value={end}
          min={start || undefined}
          onChange={(value) => {
            setEnd(value)
            setPage(0)
          }}
          onInvalidChange={setInvalidEnd}
          disabled={excel.isPending}
        />
        <Field
          type="search"
          label={t('actor')}
          value={actor}
          onChange={(value) => {
            setActor(value)
            setPage(0)
          }}
          disabled={excel.isPending}
        />
        {!target && (
          <SelectField
            native
            label={t('kind')}
            value={kind}
            onChange={(value) => {
              setKind(value)
              setPage(0)
            }}
            disabled={excel.isPending}
            options={[
              { value: 'all', label: t('all') },
              ...[
                ...new Set(
                  (history.error ? [] : (history.data ?? [])).map(
                    (row) => row.target.kind,
                  ),
                ),
              ].map((value) => ({ value, label: kindName(value) })),
            ]}
          />
        )}
      </div>
      {excel.error && <p role="alert">{t('exportFailed')}</p>}
      {history.isFetching ? (
        <p role="status">{t('common:loading')}</p>
      ) : history.error ? (
        <ErrorState
          title={forbidden ? t('denied') : t('common:error')}
          onRetry={() => void history.refetch()}
        />
      ) : invalid ? null : !rows.length ? (
        <p role="status">{t('empty')}</p>
      ) : (
        <div className={styles.results}>
          <Toolbar>
            <strong role="status">{t('count', { count: items.length })}</strong>
            {pages > 1 && (
              <>
                <Button
                  disabled={current === 0}
                  disabledReason={t('firstPage')}
                  onClick={() => setPage(current - 1)}
                >
                  {t('previous')}
                </Button>
                <span>
                  {current + 1} / {pages}
                </span>
                <Button
                  disabled={current + 1 === pages}
                  disabledReason={t('lastPage')}
                  onClick={() => setPage(current + 1)}
                >
                  {t('next')}
                </Button>
              </>
            )}
          </Toolbar>
          <DataTable
            key={current}
            tableId="settings-history"
            rowKey={(row) => row.id}
            rows={rows}
            columns={[
              {
                key: 'actor',
                label: t('actorTime'),
                minWidth: 142,
                whiteSpace: 'normal',
                render: (row) => (
                  <>
                    <time dateTime={row.occurredAt}>
                      {display.formatDateTime(row.occurredAt)}
                    </time>
                    <br />
                    {row.actorName}
                  </>
                ),
              },
              {
                key: 'target',
                label: t('actionTarget'),
                minWidth: 146,
                whiteSpace: 'normal',
                render: (row) => (
                  <>
                    <strong>{t('actions.' + row.action)}</strong>
                    <br />
                    {row.names && (
                      <>
                        {kindName(row.target.kind)}
                        <br />
                      </>
                    )}
                    {targetName(row)}
                  </>
                ),
              },
              {
                key: 'fields',
                label: t('difference'),
                minWidth: 180,
                grow: true,
                whiteSpace: 'normal',
                render: (row) =>
                  row.fields.length
                    ? row.fields.map((field) => (
                        <div key={field.field} className={styles.change}>
                          <strong>{fieldName(field)}</strong>
                          <div className={styles.value}>
                            {format(field, 'before')} → {format(field, 'after')}
                          </div>
                        </div>
                      ))
                    : '—',
              },
            ]}
          />
        </div>
      )}
    </Dialog>
  )
}
