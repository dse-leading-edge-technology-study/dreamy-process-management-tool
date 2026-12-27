import { Link } from 'react-router-dom'
import type { Change } from '../../shared/api'
import { useSession } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { Card, DataTable, StatusBadge } from '../../shared/ui'
import { useGenerationLabel } from '../generation/useGenerationLabel'
import { approvalRows, type ApprovalRow } from './approvalRows'
import { useProcessOptions } from '../processes/queries'
import { formatValue } from './format'
import { useFieldLabel } from './useFieldLabel'
import { requesterName } from './presentation'
export function ProposalDetails({ proposal }: { proposal: Change }) {
  const { t } = useTranslation('approvals')
  const display = useDisplayPreferences()
  const session = useSession()
  const fieldLabel = useFieldLabel(proposal.projectId, proposal.diffs)
  const generationLabel = useGenerationLabel()
  const label = (field: string) => {
    if (proposal.kind === 'generation' && field.startsWith('attributes.')) {
      const key = field.slice('attributes.'.length)
      return (
        generationLabel(key, proposal.generationDetails?.inputNames?.[key]) ??
        fieldLabel(field)
      )
    }
    return fieldLabel(field)
  }
  const locale = display.language === 'en' ? 'en' : 'ja'
  const rows = approvalRows(proposal, locale)
  const processes = useProcessOptions(
    'processes',
    {
      projectId: proposal.projectId,
      includeDeleted: true,
      conjunction: 'or',
      conditions: proposal.exclusions.map(({ entityId }) => ({
        field: 'id',
        operator: 'eq',
        value: entityId,
      })),
    },
    proposal.exclusions.length > 0,
  )
  const names = new Map([
    ...(processes.data?.items ?? []).map(
      (process) => [process.id, process.names[locale] || process.name] as const,
    ),
    ...rows.flatMap((row) =>
      row.entityName ? [[row.entityId, row.entityName] as const] : [],
    ),
  ])
  const value = (row: ApprovalRow, side: 'before' | 'after') => {
    const entry = row[side]
    const unit = side === 'before' ? row.beforeUnit : row.afterUnit
    const formatted =
      row.field === 'status' && typeof entry === 'string'
        ? t(`statusValues.${entry}`, { defaultValue: entry })
        : formatValue(entry, t('unset'), display.language, display.preferences)
    return unit && typeof entry === 'number'
      ? `${formatted} ${unit}`
      : formatted
  }
  return (
    <>
      <dl>
        <dt>{t('status')}</dt>
        <dd>
          <StatusBadge
            status={
              proposal.status === 'returned' ? 'rejected' : proposal.status
            }
            label={t(proposal.status)}
          />
        </dd>
        <dt>{t('base')}</dt>
        <dd>{proposal.baseVersion}</dd>
        <dt>{t('reason')}</dt>
        <dd>{proposal.reason || t('none')}</dd>
        <dt>{t('creator')}</dt>
        <dd>{requesterName(proposal, session.data?.user, t('unavailable'))}</dd>
        {proposal.requestedAt && (
          <>
            <dt>{t('requestedAt')}</dt>
            <dd>{display.formatDateTime(proposal.requestedAt)}</dd>
          </>
        )}
        <dt>{t('time')}</dt>
        <dd>{display.formatDateTime(proposal.updatedAt)}</dd>
        <dt>{t('expires')}</dt>
        <dd>{display.formatDateTime(proposal.expiresAt)}</dd>
        {proposal.decidedBy && (
          <>
            <dt>{t('approvedBy')}</dt>
            <dd>
              {proposal.decidedByName ||
                (session.data?.user?.id === proposal.decidedBy
                  ? session.data.user.name
                  : t('unavailable'))}
              {proposal.delegation &&
                ' (' +
                  t('delegated', { name: proposal.delegation.principalName }) +
                  ')'}
            </dd>
            <dt>{t('decisionReason')}</dt>
            <dd>{proposal.decisionReason || t('none')}</dd>
          </>
        )}
        {proposal.decidedAt && (
          <>
            <dt>{t('decisionAt')}</dt>
            <dd>{display.formatDateTime(proposal.decidedAt)}</dd>
          </>
        )}
      </dl>
      <Card title={t('target')}>
        <DataTable
          tableId="proposal-details"
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'entityId',
              label: t('target'),
              sortable: true,
              sortValue: (row) => row.entityName ?? '',
              render: (row) =>
                row.resource === 'processes' ? (
                  <Link
                    to={`/projects/${proposal.projectId}/processes/${row.entityId}`}
                  >
                    {row.entityName ?? t('unnamed')}
                  </Link>
                ) : (
                  (row.entityName ?? t('unnamed'))
                ),
            },
            {
              key: 'field',
              label: t('field'),
              sortable: true,
              render: (row) => label(row.field),
            },
            {
              key: 'before',
              label: t('before'),
              whiteSpace: 'nowrap',
              render: (row) => value(row, 'before'),
            },
            {
              key: 'after',
              label: t('after'),
              whiteSpace: 'nowrap',
              render: (row) => value(row, 'after'),
            },
          ]}
        />
      </Card>
      <Card title={t('impact')}>
        {proposal.warnings.length ? (
          <ul>
            {proposal.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        ) : (
          t('none')
        )}
      </Card>
      <Card title={t('exclusions')}>
        {proposal.exclusions.length ? (
          <ul>
            {proposal.exclusions.map((item) => (
              <li key={item.entityId}>
                {names.get(item.entityId) ??
                  `${t('unnamed')} (${item.entityId})`}
                : {t(item.reason)}
              </li>
            ))}
          </ul>
        ) : (
          t('none')
        )}
      </Card>
      {/* An empty list on a loaded proposal is not a live conflict check.
          Approval can still fail on a reservation in another project. */}
      {Boolean(proposal.conflicts?.length) && (
        <Card title={t('conflicts')}>
          <ul>
            {proposal.conflicts?.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </Card>
      )}
      {proposal.externalImpact && (
        <Card title={t('external')}>
          {proposal.externalImpact.length ? (
            <ul>
              {proposal.externalImpact.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ) : (
            t('none')
          )}
        </Card>
      )}
    </>
  )
}
