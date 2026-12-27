import { useEffect, useEffectEvent, useState } from 'react'
import { ChangeDialog } from '../../features/processes/ChangeDialog'
import { useProcessOptions } from '../../features/processes/queries'
import type { Change, Process, ScheduleEdit } from '../../shared/api'
import { useDisplayPreferences } from '../../shared/hooks'
import { useTranslation } from '../../shared/i18n'
import { daysBetween } from '../../shared/lib/dateOnly'
import { Button, Card, ErrorState, Toolbar } from '../../shared/ui'

// A proposal can contain cascading date shifts as well as attribute-only edits.
// Only offer date changes, and never silently re-apply a shift to every successor.
function proposedDates(proposal: Change) {
  const dates = new Map<string, ScheduleEdit>()
  for (const { resource, entityId, before, after } of proposal.diffs) {
    if (
      resource !== 'processes' ||
      !before ||
      !after ||
      !(
        'startDate' in before &&
        'endDate' in before &&
        'startDate' in after &&
        'endDate' in after
      ) ||
      !after.startDate ||
      !after.endDate ||
      (before.startDate === after.startDate && before.endDate === after.endDate)
    )
      continue
    dates.set(entityId, {
      processId: entityId,
      startDate: after.startDate,
      endDate: after.endDate,
    })
  }
  return dates
}

export function ReturnedSchedule({
  proposal,
  onAccepted,
}: {
  proposal: Change
  onAccepted: (next: Change) => void
}) {
  const { t } = useTranslation('approvals')
  const display = useDisplayPreferences()
  const [editing, setEditing] = useState<Process>()
  // Close only this editor before the parent opens the submitted proposal.
  const [accepted, setAccepted] = useState<Change>()
  const notifyAccepted = useEffectEvent(onAccepted)
  useEffect(() => {
    if (accepted) notifyAccepted(accepted)
  }, [accepted])
  // A returned proposal is a snapshot. Check today's permissions and dates
  // for the affected processes instead of replaying the old change.
  const targets = proposedDates(proposal)
  const current = useProcessOptions(
    'processes',
    {
      projectId: proposal.projectId,
      conjunction: 'or',
      conditions: Array.from(targets.keys(), (id) => ({
        field: 'id',
        operator: 'eq',
        value: id,
      })),
    },
    targets.size > 0,
  )
  if (accepted || !targets.size) return null
  if (current.isError)
    return <ErrorState onRetry={() => void current.refetch()} />
  if (current.isPending) return <p role="status">{t('loading')}</p>
  const processes = current.data.items.filter(
    (process) =>
      targets.has(process.id) &&
      process.projectId === proposal.projectId &&
      !process.deletedAt,
  )
  const proposed = editing && targets.get(editing.id)
  const days =
    editing && proposed
      ? daysBetween(editing.startDate, proposed.startDate)
      : undefined
  const shifted =
    editing &&
    proposed &&
    days === daysBetween(editing.endDate, proposed.endDate)
  return (
    <Card title={t('currentSchedule')}>
      {processes.length !== targets.size && <p>{t('missingProcess')}</p>}
      {processes.map((process) => {
        const protectedSchedule =
          process.fixed || process.actualStartDate || process.actualEndDate
        return (
          <Toolbar key={process.id}>
            <span>
              {process.code}{' '}
              {process.names[display.language === 'en' ? 'en' : 'ja'] ||
                process.name}
            </span>
            <span>
              {display.formatDate(process.startDate)} –{' '}
              {display.formatDate(process.endDate)}
            </span>
            <Button
              disabled={
                !process.permissions?.canSchedule ||
                Boolean(protectedSchedule) ||
                current.isFetching
              }
              disabledReason={
                current.isFetching
                  ? t('common:disabledReasons.loading')
                  : protectedSchedule
                    ? t('processDetail:protected')
                    : t('common:disabledReasons.permission')
              }
              onClick={() => setEditing(process)}
            >
              {t('resubmitSchedule')}
            </Button>
          </Toolbar>
        )
      })}
      {editing && proposed && (
        <ChangeDialog
          projectId={proposal.projectId}
          processes={[editing]}
          initialDays={shifted ? days : undefined}
          initialEdits={shifted ? undefined : [proposed]}
          onClose={() => setEditing(undefined)}
          onAccepted={setAccepted}
        />
      )}
    </Card>
  )
}
