import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useApi, type Process, type ProcessMetadata } from '../../shared/api'
import { isProcessIcon, processIconNames } from '../../shared/api/processIcons'
import { useTranslation } from '../../shared/i18n'
import { useDisplayPreferences } from '../../shared/hooks'
import { Button, Card, DataTable, EmptyState } from '../../shared/ui'
import { ApiFeedback } from './ApiFeedback'
import { useProcessOptions } from './queries'

export function ProcessHistory({
  process,
  metadata,
}: {
  process: Process
  metadata?: ProcessMetadata
}) {
  const api = useApi()
  const { t, i18n } = useTranslation('processDetail')
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ja'
  const display = useDisplayPreferences()
  const [open, setOpen] = useState(false)
  const history = useQuery({
    queryKey: ['process-history', process.id, process.version],
    enabled: open,
    queryFn: () => api.getProcessHistory(process.id),
  })
  const resources = useProcessOptions('resources', {
    projectId: process.projectId,
  })
  const processes = useProcessOptions('processes', { includeDeleted: true })
  const versions = useProcessOptions('versions')
  const aliases: Record<string, string> = {
    parentId: 'parent',
    resourceIds: 'resources',
    assigneeIds: 'assignees',
    responsibleId: 'owner',
    relationships: 'relationships',
    resourceAllocations: 'resourceAllocations',
    deletedAt: 'deletedAt',
    typeCode: 'type',
    typeId: 'type',
    dependencyLinks: 'dependencies',
    dependencies: 'dependencies',
    predecessorIds: 'dependencies',
    names: 'name',
    role: 'allocationRole',
    kind: 'relationshipType',
    targetProcessId: 'targetProcess',
    targetVersionId: 'baselineVersion',
    resourceId: 'resources',
  }
  const label = (field: string) => {
    const definition = [
      ...(metadata?.fields ?? []),
      ...(metadata?.attributes ?? []),
      ...(metadata?.allocations?.fields ?? []),
    ].find((definition) => definition.id === field)
    return (
      definition?.names[language] ||
      definition?.names.ja ||
      t(aliases[field] ?? field, { defaultValue: t('attributes') })
    )
  }
  const value = (field: string, data: unknown): string => {
    if (data == null || data === '') return '—'
    if (typeof data === 'number') return display.formatNumber(data)
    if (typeof data === 'boolean')
      return t(data ? 'booleanTrue' : 'booleanFalse', { ns: 'processes' })
    if (typeof data === 'string') {
      if (field === 'iconOverride')
        return isProcessIcon(data)
          ? processIconNames[data][language]
          : t('unavailableTarget')
      if (field === 'deletedAt') return display.formatDateTime(data)
      if (
        [
          'startDate',
          'endDate',
          'actualStartDate',
          'actualEndDate',
          'dueDate',
          'effectiveStartDate',
          'effectiveEndDate',
        ].includes(field) ||
        metadata?.attributes.find((attribute) => attribute.id === field)
          ?.type === 'date'
      )
        return display.formatDate(data)
      if (field === 'status')
        return t(`statuses.${data}`, { ns: 'processes', defaultValue: data })
      if (field === 'source' && (data === 'manual' || data === 'generated'))
        return t(`sources.${data}`)
      if (
        [
          'parentId',
          'targetProcessId',
          'dependencies',
          'predecessorIds',
        ].includes(field)
      )
        return (
          processes.data?.items.find((process) => process.id === data)?.name ??
          t('unavailableTarget')
        )
      if (['resourceId', 'resourceIds'].includes(field)) {
        const resource = resources.data?.items.find(
          (resource) => resource.id === data,
        )
        return (
          resource?.names[language] ||
          resource?.names.ja ||
          t('unavailableTarget')
        )
      }
      if (['responsibleId', 'assigneeIds'].includes(field)) {
        const person = metadata?.assignees?.find((person) => person.id === data)
        return (
          person?.names[language] || person?.names.ja || t('unavailableTarget')
        )
      }
      if (field === 'kind') {
        const kind = metadata?.relations?.kinds.find(
          (kind) => kind.code === data,
        )
        return kind?.names[language] || kind?.names.ja || t('relationships')
      }
      if (field === 'targetVersionId') {
        const version = versions.data?.items.find(
          (version) => version.id === data,
        )
        return (
          version?.names[language] ||
          version?.names.ja ||
          t('unavailableTarget')
        )
      }
      if (field === 'typeCode' || field === 'typeId') {
        const type = metadata?.processTypes.find((type) => type.id === data)
        return type?.names[language] || type?.names.ja || t('unavailableTarget')
      }
      if (field === 'role') {
        const role = metadata?.allocations?.roles.find(
          (role) => role.code === data,
        )
        return (
          role?.names[language] || role?.names.ja || t('resourceAllocations')
        )
      }
      const definition = metadata?.attributes.find(
        (attribute) => attribute.id === field,
      )
      if (definition?.type === 'select') {
        const option = definition.options?.find(
          (option) => option.code === data,
        )
        return (
          option?.names[language] || option?.names.ja || t('unavailableTarget')
        )
      }
      return data
    }
    if (Array.isArray(data))
      return data.map((item) => value(field, item)).join(' · ') || '—'
    if (typeof data === 'object')
      return (
        Object.entries(data)
          .filter(
            ([field]) =>
              ![
                'id',
                'version',
                'permissions',
                'updatedAt',
                'projectId',
              ].includes(field),
          )
          .map(([field, data]) => `${label(field)}: ${value(field, data)}`)
          .join(' · ') || '—'
      )
    return '—'
  }
  return (
    <Card title={t('history')}>
      <Button
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {t('history')}
      </Button>
      {open &&
        (history.isPending ? (
          <p role="status">{t('loading', { ns: 'common' })}</p>
        ) : history.isError ? (
          <ApiFeedback
            error={history.error}
            onRetry={() => void history.refetch()}
          />
        ) : history.data?.length ? (
          <DataTable
            tableId="process-history"
            rows={history.data}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'action',
                label: t('historyAction'),
                render: (row) => t(`historyActions.${row.action}`),
              },
              {
                key: 'actor',
                label: t('historyActor'),
                render: (row) => row.actorName,
              },
              {
                key: 'time',
                label: t('historyTime'),
                render: (row) => display.formatDateTime(row.occurredAt),
              },
              {
                key: 'reason',
                label: t('reason'),
                render: (row) => row.reason || '—',
              },
              {
                key: 'version',
                label: t('version'),
                kind: 'number',
                render: (row) => display.formatNumber(row.version),
              },
              {
                key: 'changes',
                label: t('differences'),
                render: (row) => {
                  const before = new Map(
                    row.before ? Object.entries(row.before) : [],
                  )
                  const after = new Map(
                    row.after ? Object.entries(row.after) : [],
                  )
                  return [...new Set([...before.keys(), ...after.keys()])]
                    .filter(
                      (field) =>
                        ![
                          'id',
                          'version',
                          'permissions',
                          'updatedAt',
                          'projectId',
                        ].includes(field) &&
                        JSON.stringify(before.get(field)) !==
                          JSON.stringify(after.get(field)),
                    )
                    .map((field) => (
                      <p key={field}>
                        <strong>{label(field)}</strong>:{' '}
                        {value(field, before.get(field))} →{' '}
                        {value(field, after.get(field))}
                      </p>
                    ))
                },
              },
            ]}
          />
        ) : (
          <EmptyState title={t('noHistory')} />
        ))}
    </Card>
  )
}
