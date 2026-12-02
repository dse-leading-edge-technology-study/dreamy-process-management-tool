import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSave, type Process, type Project } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { Button, DataTable, Dialog, Field, Toolbar } from '../../shared/ui'
import {
  filterMyProcesses,
  processWarnings,
  toDateOnly,
  type ProcessFilter,
} from './model'
import { namespace } from './messages'

const filters = ['all', 'today', 'week', 'overdue'] as const
const filterKeys = {
  all: 'filterAll',
  today: 'filterToday',
  week: 'filterWeek',
  overdue: 'filterOverdue',
} as const

interface Props {
  processes: readonly Process[]
  projects: readonly Project[]
  userId: string
  locale: 'ja' | 'en'
}

export function MyProcesses({ processes, projects, userId, locale }: Props) {
  const { t } = useTranslation(namespace)
  const display = useDisplayPreferences()
  const navigate = useNavigate()
  const save = useSave('processes')
  const [filter, setFilter] = useState<ProcessFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState(false)
  const today = toDateOnly(new Date())
  const rows = filterMyProcesses(
    processes,
    userId,
    projects.map((project) => project.id),
    filter,
    today,
  )
  const selected = processes.find((process) => process.id === selectedId)
  const project = projects.find((item) => item.id === selected?.projectId)
  const projectName = (item?: Project) => item?.names[locale] || item?.names.ja
  const parsed = /^\d{1,3}$/.test(progress.trim()) ? Number(progress) : NaN
  const valid = parsed >= 0 && parsed <= 100
  const canEdit = selected?.permissions?.editableFields.includes('progress')
  const close = () => {
    setSelectedId(null)
    setFailed(false)
  }
  const submit = async () => {
    if (!selected || !valid) return
    setFailed(false)
    try {
      await save.mutateAsync({
        id: selected.id,
        input: { version: selected.version, progress: parsed },
      })
      close()
    } catch {
      setFailed(true)
    }
  }
  return (
    <>
      <Toolbar role="group" aria-label={t('filterLabel')}>
        {filters.map((value) => (
          <Button
            key={value}
            aria-pressed={filter === value}
            variant={filter === value ? 'primary' : 'ghost'}
            onClick={() => setFilter(value)}
          >
            {t(filterKeys[value])}
          </Button>
        ))}
      </Toolbar>
      <DataTable
        columns={[
          {
            key: 'name',
            label: t('processName'),
            render: (process) => process.names[locale] || process.names.ja,
          },
          {
            key: 'projectId',
            label: t('projectName'),
            render: (process) =>
              projectName(
                projects.find((item) => item.id === process.projectId),
              ),
          },
          {
            key: 'endDate',
            label: t('dueDate'),
            render: (process) => display.formatDate(process.endDate),
          },
          {
            key: 'progress',
            label: t('progress'),
            render: (process) => `${process.progress}%`,
          },
          {
            key: 'warnings',
            label: t('warning'),
            render: (process) => {
              const warnings = processWarnings(process, today)
              return warnings.length
                ? warnings
                    .map((warning) =>
                      t(
                        warning === 'overdue'
                          ? 'warningOverdue'
                          : 'warningBlocked',
                      ),
                    )
                    .join(' / ')
                : t('noWarning')
            },
          },
        ]}
        rows={rows}
        rowKey={(process) => process.id}
        onRowClick={(process) => {
          setProgress(String(process.progress))
          setFailed(false)
          setSelectedId(process.id)
        }}
      />
      <Dialog
        title={t('detailTitle')}
        open={Boolean(selected)}
        onClose={close}
        dirty={Boolean(selected) && progress !== String(selected?.progress)}
        footer={
          <>
            <Button
              onClick={() => {
                if (!selected) return
                navigate(
                  `/projects/${encodeURIComponent(selected.projectId)}/processes/${encodeURIComponent(selected.id)}`,
                )
              }}
            >
              {t('openDetail')}
            </Button>
            <Button onClick={close}>{t('cancel')}</Button>
            <Button
              variant="primary"
              pending={save.isPending}
              disabled={!canEdit || !valid}
              disabledReason={
                !canEdit ? t('progressReadOnly') : t('progressInvalid')
              }
              onClick={() => void submit()}
            >
              {t('save')}
            </Button>
          </>
        }
      >
        {selected && (
          <dl>
            <dt>{t('processName')}</dt>
            <dd>{selected.names[locale] || selected.names.ja}</dd>
            <dt>{t('projectName')}</dt>
            <dd>{projectName(project)}</dd>
            <dt>{t('plannedPeriod')}</dt>
            <dd>
              {display.formatDate(selected.startDate)} -{' '}
              {display.formatDate(selected.endDate)}
            </dd>
            <dt>{t('status')}</dt>
            <dd>{t(`statusValues.${selected.status}`)}</dd>
          </dl>
        )}
        <Field
          label={t('progressInput')}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={progress}
          disabled={!canEdit}
          onChange={setProgress}
          error={progress !== '' && !valid ? t('progressInvalid') : undefined}
        />
        {failed && <p role="alert">{t('saveFailed')}</p>}
      </Dialog>
    </>
  )
}
