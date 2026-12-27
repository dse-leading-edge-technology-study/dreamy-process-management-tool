import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  DataTable,
  Dialog,
  ErrorState,
  SelectField,
  StatusBadge,
  Toolbar,
} from '../../shared/ui'
import {
  inspectionRules,
  type PlanFinding,
  type PlanInspection,
} from '../../shared/api/planInspection'
import { usePlanInspection } from './usePlanInspection'
import { namespace } from './messages'
import styles from './inspection.module.css'

export function PlanInspectionButton({ projectId }: { projectId: string }) {
  const { t } = useTranslation(namespace)
  const [params, setParams] = useSearchParams()
  const open = params.get('inspect') === '1'
  const setOpen = (value: boolean) => {
    const next = new URLSearchParams(params)
    if (value) next.set('inspect', '1')
    else next.delete('inspect')
    setParams(next, { replace: true })
  }
  const inspection = usePlanInspection(open ? projectId : undefined)
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('title')}</Button>
      {open && (
        <Dialog
          title={t('title')}
          open
          onClose={() => setOpen(false)}
          footer={
            <Button
              pending={inspection.isFetching}
              onClick={() => void inspection.refetch()}
            >
              {t('common:refresh')}
            </Button>
          }
        >
          {inspection.isFetching ? (
            <p role="status">{t('checking')}</p>
          ) : inspection.error ? (
            <ErrorState onRetry={() => void inspection.refetch()} />
          ) : (
            inspection.data && (
              <InspectionResults
                projectId={projectId}
                report={inspection.data}
              />
            )
          )}
        </Dialog>
      )}
    </>
  )
}

const pageSize = 10
export function InspectionResults({
  report,
  projectId,
}: {
  report: PlanInspection
  projectId?: string
}) {
  const { t, i18n } = useTranslation(namespace)
  const locale = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const [level, setLevel] = useState('all')
  const [rule, setRule] = useState('all')
  const [page, setPage] = useState(0)
  const labels = new Map(
    inspectionRules.map(([key, ja, en]) => [key, locale === 'en' ? en : ja]),
  )
  const errors = report.findings.filter(
    (row) => row.severity === 'error',
  ).length
  const filtered = report.findings
    .filter(
      (row) =>
        (level === 'all' || level === row.severity) &&
        (rule === 'all' || rule === row.rule),
    )
    .sort(
      (left, right) =>
        Number(right.severity === 'error') - Number(left.severity === 'error'),
    )
  const pages = Math.ceil(filtered.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  const rows = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const description = (row: PlanFinding) => {
    const details = [
      ...row.details.map((detail) => t('details.' + detail)),
      ...row.relatedCodes,
    ]
    if (row.rule === 'checkPlanning' || row.rule === 'checkActual')
      return t('missing', {
        items: details.join(locale === 'ja' ? '、' : ', '),
      })
    return (
      labels.get(row.rule) +
      (details.length
        ? ' · ' + details.join(locale === 'ja' ? '、' : ', ')
        : '')
    )
  }
  return (
    <div className={styles.inspection}>
      <strong role="status">
        {t('summary', {
          total: report.total,
          errors,
          warnings: report.findings.length - errors,
        })}
      </strong>
      {report.findings.length > 0 && (
        <Toolbar>
          <SelectField
            label={t('level')}
            value={level}
            onChange={(value) => {
              setLevel(value)
              setPage(0)
            }}
            options={[
              { value: 'all', label: t('all') },
              { value: 'error', label: t('error') },
              { value: 'warning', label: t('warning') },
            ]}
          />
          <SelectField
            label={t('rule')}
            value={rule}
            onChange={(value) => {
              setRule(value)
              setPage(0)
            }}
            options={[
              { value: 'all', label: t('all') },
              ...[...labels].map(([value, label]) => ({ value, label })),
            ]}
          />
        </Toolbar>
      )}
      {rows.length ? (
        <DataTable
          key={[current, level, rule].join(':')}
          tableId="plan-inspection"
          rows={rows}
          rowKey={(row) => row.rule + ':' + row.processId}
          columns={[
            {
              key: 'severity',
              label: t('level'),
              minWidth: 90,
              render: (row) => (
                <StatusBadge status={row.severity} label={t(row.severity)} />
              ),
            },
            {
              key: 'process',
              label: t('process'),
              minWidth: 144,
              whiteSpace: 'normal',
              render: (row) => {
                const name = (
                  <>
                    {row.names[locale]}
                    <br />
                    {row.code}
                  </>
                )
                return projectId ? (
                  <Link
                    to={`/projects/${encodeURIComponent(projectId)}/processes/${encodeURIComponent(row.processId)}`}
                  >
                    {name}
                  </Link>
                ) : (
                  name
                )
              },
            },
            {
              key: 'result',
              label: t('result'),
              minWidth: 170,
              grow: true,
              whiteSpace: 'normal',
              render: description,
            },
          ]}
        />
      ) : (
        <p>{t('noFindings')}</p>
      )}
      {pages > 1 && (
        <Toolbar>
          <Button
            disabled={!current}
            disabledReason={t('firstPage')}
            onClick={() => setPage(current - 1)}
          >
            {t('previous')}
          </Button>
          <span>
            {t('pages', { page: current + 1, pages, count: filtered.length })}
          </span>
          <Button
            disabled={current + 1 === pages}
            disabledReason={t('lastPage')}
            onClick={() => setPage(current + 1)}
          >
            {t('next')}
          </Button>
        </Toolbar>
      )}
    </div>
  )
}
