import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ApiError,
  useApi,
  useCollection,
  useEntity,
  useSession,
  invalidateFresh,
} from '../../shared/api'
import type { Change, SearchCondition } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  ErrorState,
  FilterBar,
  ListPageHeader,
  SelectField,
  StatusBadge,
  TextAreaField,
} from '../../shared/ui'
import { ProposalDetails } from '../../features/governance/ProposalDetails'
import { useDisplayPreferences } from '../../shared/hooks'
import { Failure } from '../../features/governance/Failure'
import { decideProposal } from '../../features/governance/workflow'
import styles from './decision.module.css'
import { ReturnedSchedule } from './ReturnedSchedule'
import { Receipt } from '../../features/governance/Receipt'
import {
  proposalTitle,
  requesterName,
} from '../../features/governance/presentation'

function MyReturns({ userId }: { userId: string }) {
  const { t } = useTranslation('approvals')
  const returned = useCollection('changes', {
    status: 'returned',
    conditions: [{ field: 'requestedBy', operator: 'eq', value: userId }],
    sort: 'updatedAt',
    direction: 'desc',
    limit: 1,
  })
  if (returned.isError)
    return (
      <Button variant="ghost" onClick={() => void returned.refetch()}>
        {t('retryReturns')}
      </Button>
    )
  if (returned.isPending) return <span role="status">{t('loading')}</span>
  if (!returned.data.total) return null
  const params = new URLSearchParams({ status: 'myReturns' })
  if (returned.data.total === 1)
    params.set('proposal', returned.data.items[0].id)
  return (
    <Link to={`/approvals?${params}`}>
      {t('myReturnCount', { count: returned.data.total })}
    </Link>
  )
}

function Decision({
  id,
  onClose,
  onAccepted,
}: {
  id: string
  onClose: () => void
  onAccepted: (next: Change) => void
}) {
  const { t, i18n } = useTranslation('approvals')
  const api = useApi()
  const cache = useQueryClient()
  const session = useSession()
  const proposal = useEntity('changes', id)
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)
  const [entryConflict, setEntryConflict] = useState<string>()
  const reasonInput = useRef<HTMLTextAreaElement>(null)
  const [confirmation, setConfirmation] = useState<'approve' | 'return' | null>(
    null,
  )
  const [operationId, setOperationId] = useState<string | null>(null)
  const decision = useMutation({
    mutationFn: ({
      item,
      action,
      operation,
    }: {
      item: Change
      action: 'approve' | 'return'
      operation: string
    }) => decideProposal(api, item, action, reason, operation),
    onSuccess: async () => {
      setConfirmation(null)
      setReason('')
      await invalidateFresh(cache, { queryKey: ['workspace'] })
    },
    onError: (error) => {
      setConfirmation(null)
      if (!(error instanceof ApiError) || error.problem.status !== 422) return
      const { code, errors } = error.problem
      const number = errors?.processCode?.[0]
      if (code === 'duplicate-process-code' && number)
        setEntryConflict(t('numberInUse', { number }))
      else if (
        [
          'process-code-required',
          'completion-date-required',
          'completion-progress',
          'progress-status',
        ].includes(code)
      )
        setEntryConflict(t('entryPolicyConflict'))
      else return
      // A definitive validation failure left the proposal pending. Keep
      // Return available without treating this as an unknown decision.
      decision.reset()
    },
    retry: false,
  })
  const unknown =
    decision.error instanceof ApiError &&
    decision.error.problem.code === 'result-unknown'
  const reload = () => {
    setEntryConflict(undefined)
    void proposal.refetch().then((result) => {
      if (!result.error && !unknown) decision.reset()
    })
  }
  const openConfirmation = (action: 'approve' | 'return') => {
    const required =
      action === 'return'
        ? proposal.data?.policy?.returnReasonRequired
        : proposal.data?.policy?.approveReasonRequired
    if (required && !reason.trim()) {
      setValidation(true)
      reasonInput.current?.focus()
      return
    }
    setValidation(false)
    setConfirmation(action)
  }
  return (
    <Dialog
      title={
        proposal.data
          ? proposalTitle(proposal.data, i18n.language, t(proposal.data.kind))
          : t('proposal')
      }
      open
      onClose={() => {
        if (!decision.isPending) onClose()
      }}
      dirty={Boolean(reason)}
      footer={
        <>
          <Button
            disabled={decision.isPending}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={reload}
          >
            {t('refresh')}
          </Button>
          {entryConflict && (
            <span role="alert" className={styles.conflict}>
              {entryConflict}
            </span>
          )}
          <Button
            disabled={
              !proposal.data?.policy?.canReturn ||
              proposal.data?.status !== 'pending' ||
              decision.isPending ||
              Boolean(decision.error)
            }
            disabledReason={t(
              `common:disabledReasons.${decision.isPending ? 'pending' : decision.error ? 'reload' : !proposal.data ? 'loading' : proposal.data.status !== 'pending' ? 'approved' : 'permission'}`,
            )}
            variant="danger"
            onClick={() => openConfirmation('return')}
          >
            {t('return')}
          </Button>
          <Button
            disabled={
              !proposal.data?.policy?.canApprove ||
              proposal.data?.status !== 'pending' ||
              decision.isPending ||
              Boolean(decision.error)
            }
            disabledReason={t(
              `common:disabledReasons.${decision.isPending ? 'pending' : decision.error ? 'reload' : !proposal.data ? 'loading' : proposal.data.status !== 'pending' ? 'approved' : 'permission'}`,
            )}
            variant="primary"
            onClick={() => openConfirmation('approve')}
          >
            {t('approve')}
          </Button>
        </>
      }
    >
      {proposal.isPending && <p role="status">{t('loading')}</p>}
      {proposal.error && (
        <Failure
          error={proposal.error}
          onReload={() => {
            void proposal.refetch()
          }}
        />
      )}
      {decision.error && <Failure error={decision.error} onReload={reload} />}
      {decision.error && operationId && (
        <Receipt
          operationId={operationId}
          onAccepted={() => {
            decision.reset()
            setReason('')
            void invalidateFresh(cache, { queryKey: ['workspace'] })
          }}
          onNotFound={() => decision.reset()}
        />
      )}
      {proposal.data && (
        <>
          {proposal.data.status === 'returned' &&
            proposal.data.kind === 'schedule' &&
            proposal.data.requestedBy === session.data?.user?.id && (
              <ReturnedSchedule
                proposal={proposal.data}
                onAccepted={onAccepted}
              />
            )}
          <ProposalDetails proposal={proposal.data} />
          <TextAreaField
            ref={reasonInput}
            label={t('decisionReason')}
            value={reason}
            onChange={setReason}
            error={validation ? t('required') : undefined}
            disabled={decision.isPending || proposal.data.status !== 'pending'}
          />
        </>
      )}
      <ConfirmDialog
        title={t(
          confirmation === 'return' ? 'confirmReturn' : 'confirmApprove',
        )}
        open={confirmation !== null}
        onClose={() => setConfirmation(null)}
        pending={decision.isPending}
        danger={confirmation === 'return'}
        confirmLabel={t(confirmation === 'return' ? 'return' : 'approve')}
        onConfirm={() => {
          if (proposal.data && confirmation) {
            setEntryConflict(undefined)
            const operation = crypto.randomUUID()
            setOperationId(operation)
            decision.mutate({
              item: proposal.data,
              action: confirmation,
              operation,
            })
          }
        }}
      >
        {reason}
      </ConfirmDialog>
    </Dialog>
  )
}

export default function ApprovalsPage() {
  const { t, i18n } = useTranslation('approvals')
  const [params, setParams] = useSearchParams()
  const session = useSession()
  const cache = useQueryClient()
  const status = params.get('status') ?? 'pending'
  const kind = params.get('type') ?? 'all'
  const projectId = params.get('project') ?? 'all'
  const conditions: SearchCondition[] = []
  if (kind !== 'all')
    conditions.push({ field: 'kind', operator: 'eq', value: kind })
  if (status === 'myReturns')
    conditions.push({
      field: 'requestedBy',
      operator: 'eq',
      value: session.data?.user?.id ?? '',
    })
  const proposals = useCollection('changes', {
    status:
      status === 'all'
        ? undefined
        : status === 'myReturns'
          ? 'returned'
          : status,
    projectId: projectId === 'all' ? undefined : projectId,
    conditions: conditions.length ? conditions : undefined,
    sort: 'updatedAt',
    direction: 'desc',
    cursor: params.get('cursor') ?? undefined,
  })
  const projects = useCollection('projects', { limit: 1000 })
  const display = useDisplayPreferences()
  const selected = params.get('proposal')
  const changeFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.set(key, value)
    if (key !== 'cursor') next.delete('cursor')
    setParams(next)
  }
  const select = (id?: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('proposal', id)
    else next.delete('proposal')
    setParams(next)
  }
  return (
    <>
      <ListPageHeader
        title={t('title')}
        onRefresh={() => {
          void invalidateFresh(cache, { queryKey: ['workspace', 'changes'] })
        }}
        summary={
          session.data?.user && <MyReturns userId={session.data.user.id} />
        }
        filters={
          <FilterBar
            active={
              status !== 'pending' || kind !== 'all' || projectId !== 'all'
            }
            onClear={() => {
              const next = new URLSearchParams(params)
              for (const key of ['status', 'type', 'project', 'cursor'])
                next.delete(key)
              setParams(next)
            }}
          >
            <SelectField
              label={t('status')}
              value={status}
              onChange={(value) => changeFilter('status', value)}
              options={[
                'pending',
                'all',
                'approved',
                'returned',
                'myReturns',
              ].map((value) => ({ value, label: t(value) }))}
            />
            <SelectField
              label={t('type')}
              value={kind}
              onChange={(value) => changeFilter('type', value)}
              options={[
                'all',
                'schedule',
                'generation',
                'restore',
                'master',
                'actual-release',
                'draft-promotion',
              ].map((value) => ({ value, label: t(value) }))}
            />
            <SelectField
              label={t('project')}
              value={projectId}
              onChange={(value) => changeFilter('project', value)}
              options={[
                { value: 'all', label: t('all') },
                ...(projects.data?.items ?? []).map((project) => ({
                  value: project.id,
                  label:
                    project.names[i18n.language === 'en' ? 'en' : 'ja'] ||
                    project.name,
                })),
              ]}
            />
          </FilterBar>
        }
      />
      {proposals.isPending && <p role="status">{t('loading')}</p>}
      {proposals.error && (
        <ErrorState
          onRetry={() => {
            void invalidateFresh(cache, { queryKey: ['workspace', 'changes'] })
          }}
        />
      )}
      {proposals.data && (
        <DataTable
          tableId="approvals"
          fill
          rows={proposals.data.items}
          rowKey={(row) => row.id}
          onRowClick={(row) => select(row.id)}
          columns={[
            {
              key: 'reason',
              label: t('proposal'),
              kind: 'name',
              sortable: true,
              render: (row) => proposalTitle(row, i18n.language, t(row.kind)),
            },
            {
              key: 'kind',
              label: t('type'),
              kind: 'status',
              render: (row) => t(row.kind),
              sortable: true,
            },
            {
              key: 'projectId',
              label: t('project'),
              kind: 'code',
              render: (row) =>
                projects.data?.items.find(
                  (project) => project.id === row.projectId,
                )?.names[i18n.language === 'en' ? 'en' : 'ja'] ?? row.projectId,
            },
            {
              key: 'status',
              label: t('status'),
              kind: 'status',
              render: (row) => (
                <StatusBadge
                  status={row.status === 'returned' ? 'rejected' : row.status}
                  label={t(row.status)}
                />
              ),
            },
            {
              key: 'baseVersion',
              label: t('base'),
              kind: 'code',
              sortable: true,
            },
            {
              key: 'requestedBy',
              label: t('creator'),
              kind: 'code',
              sortable: true,
              render: (row) =>
                requesterName(row, session.data?.user, t('unavailable')),
            },
            {
              key: 'updatedAt',
              label: t('time'),
              kind: 'date',
              render: (row) => display.formatDateTime(row.updatedAt),
              sortable: true,
            },
          ]}
        />
      )}
      {proposals.data?.nextCursor && (
        <Button
          onClick={() => changeFilter('cursor', proposals.data!.nextCursor!)}
        >
          {t('next')}
        </Button>
      )}
      {params.has('cursor') && (
        <Button
          onClick={() => {
            const next = new URLSearchParams(params)
            next.delete('cursor')
            setParams(next)
          }}
        >
          {t('first')}
        </Button>
      )}
      {selected && (
        <Decision
          key={selected}
          id={selected}
          onClose={() => select()}
          onAccepted={(next) =>
            setParams({ status: next.status, proposal: next.id })
          }
        />
      )}
    </>
  )
}
