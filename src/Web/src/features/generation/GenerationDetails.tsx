import type { Change } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { Card, DataTable } from '../../shared/ui'

export function GenerationDetails({
  details,
  processLabels,
}: {
  details: NonNullable<Change['generationDetails']>
  processLabels: ReadonlyMap<string, { code: string; name: string }>
}) {
  const { t } = useTranslation('generation')
  const display = useDisplayPreferences()
  const number = (value: number | null) =>
    value === null
      ? '—'
      : display.formatNumber(value, {
          maximumFractionDigits: 20,
        })
  const date = (value: string | null) =>
    value === null ? '—' : display.formatDate(value)
  const allocation = details.allocation
  return (
    <Card title={t('allocation')}>
      <dl>
        <dt>{t('template')}</dt>
        <dd>
          {details.templateId} · {t('version')} {details.templateVersion}
        </dd>
        <dt>{t('validFrom')}</dt>
        <dd>{date(details.validFrom)}</dd>
        <dt>{t('validTo')}</dt>
        <dd>{date(details.validTo)}</dd>
        <dt>{t('maxDepth')}</dt>
        <dd>{number(details.maxDepth)}</dd>
        {allocation && (
          <>
            <dt>{t('allocationMethod')}</dt>
            <dd>
              {t(`allocationMethods.${allocation.method}`, {
                defaultValue: allocation.method,
              })}
            </dd>
            <dt>{t('roundingUnit')}</dt>
            <dd>{number(allocation.roundingUnit)}</dd>
            <dt>{t('residualTarget')}</dt>
            <dd>
              {allocation.residualTarget === null
                ? '—'
                : t(`residualTargets.${allocation.residualTarget}`, {
                    defaultValue: allocation.residualTarget,
                  })}
            </dd>
            <dt>{t('unit')}</dt>
            <dd>{allocation.unit ?? '—'}</dd>
            <dt>{t('parentEffort')}</dt>
            <dd>{number(allocation.parentEffort)}</dd>
            <dt>{t('allocatedEffort')}</dt>
            <dd>{number(allocation.allocatedEffort)}</dd>
          </>
        )}
      </dl>
      {allocation && (
        <DataTable
          tableId="generation-details"
          rows={allocation.rows}
          rowKey={(row) => row.entityId}
          caption={t('allocationResult')}
          columns={[
            {
              key: 'code',
              label: t('code'),
              kind: 'code',
              render: (row) => processLabels.get(row.entityId)?.code ?? '—',
            },
            {
              key: 'name',
              label: t('name'),
              kind: 'name',
              pinned: true,
              render: (row) => processLabels.get(row.entityId)?.name ?? '—',
            },
            {
              key: 'effort',
              label: t('effort'),
              kind: 'number',
              render: (row) => number(row.effort),
            },
            {
              key: 'residual',
              label: t('residual'),
              kind: 'number',
              render: (row) => number(row.residual),
            },
          ]}
        />
      )}
    </Card>
  )
}
