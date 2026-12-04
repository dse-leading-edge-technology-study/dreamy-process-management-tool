import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { Change, RestoreInput } from '../../shared/api'
import { ApiError, useApi, useEntity, invalidateFresh } from '../../shared/api'
import { useTranslation } from '../../shared/i18n'
import { Button, Dialog, SelectField, TextAreaField } from '../../shared/ui'
import { Failure } from '../governance/Failure'
import { ProposalDetails } from '../governance/ProposalDetails'
import { Receipt } from '../governance/Receipt'
import { requestRestore } from '../governance/workflow'

export function RestoreDialog({
  projectId,
  versionId,
  onClose,
}: {
  projectId: string
  versionId: string
  onClose: () => void
}) {
  const { t } = useTranslation('versions')
  const api = useApi()
  const cache = useQueryClient()
  const project = useEntity('projects', projectId)
  const version = useEntity('versions', versionId)
  const [scope, setScope] = useState('')
  const [reason, setReason] = useState('')
  const [validation, setValidation] = useState(false)
  const [preview, setPreview] = useState<Change | null>(null)
  const [operationId, setOperationId] = useState<string | null>(null)
  const [accepted, setAccepted] = useState<Change | null>(null)
  const previewMutation = useMutation({
    mutationFn: () =>
      api.previewRestore({
        projectId,
        versionId,
        baseVersion: project.data!.version,
        scope: scope as RestoreInput['scope'],
        reason,
      }),
    onSuccess: (result) => {
      setPreview(result)
      setOperationId(crypto.randomUUID())
      submit.reset()
    },
    retry: false,
  })
  const submit = useMutation({
    mutationFn: () => requestRestore(api, preview!, reason, operationId!),
    onSuccess: async (result) => {
      setAccepted(result)
      await invalidateFresh(cache, { queryKey: ['workspace'] })
    },
    retry: false,
  })
  const busy = previewMutation.isPending || submit.isPending
  const resetPreview = () => {
    setPreview(null)
    setOperationId(null)
    previewMutation.reset()
    submit.reset()
  }
  const required = version.data?.policy?.restoreReasonRequired
  const previewRestore = () => {
    if (!scope || (required && !reason.trim())) {
      setValidation(true)
      return
    }
    setValidation(false)
    previewMutation.mutate()
  }
  const unknown =
    submit.error instanceof ApiError &&
    submit.error.problem.code === 'result-unknown'
  const reload = () => {
    void Promise.all([project.refetch(), version.refetch()]).then((results) => {
      if (!unknown && results.every((result) => !result.error)) resetPreview()
    })
  }
  return (
    <Dialog
      title={t('restore')}
      open
      onClose={() => {
        if (!busy) onClose()
      }}
      dirty={Boolean(reason || scope) && !accepted}
      footer={
        <>
          <Button
            disabled={busy}
            disabledReason={t('common:disabledReasons.pending')}
            onClick={reload}
          >
            {t('refresh')}
          </Button>
          <Button
            disabled={
              busy ||
              !version.data?.policy?.canRestore ||
              Boolean(accepted) ||
              Boolean(submit.error)
            }
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : accepted ? 'approved' : submit.error ? 'receipt' : 'restore'}`,
            )}
            onClick={previewRestore}
          >
            {t('previewRestore')}
          </Button>
          <Button
            variant="primary"
            pending={submit.isPending}
            disabled={
              !preview || busy || Boolean(accepted) || Boolean(submit.error)
            }
            disabledReason={t(
              `common:disabledReasons.${busy ? 'pending' : accepted ? 'approved' : submit.error ? 'receipt' : 'preview'}`,
            )}
            onClick={() => submit.mutate()}
          >
            {t('request')}
          </Button>
        </>
      }
    >
      {(project.isPending || version.isPending) && (
        <p role="status">{t('loading')}</p>
      )}
      {(project.error || version.error) && (
        <Failure error={project.error ?? version.error} onReload={reload} />
      )}
      {version.data && (
        <p>
          {t('selection')}: {version.data.number} — {version.data.name}
        </p>
      )}
      <SelectField
        label={t('scope')}
        value={scope}
        onChange={(value) => {
          setScope(value)
          resetPreview()
        }}
        required
        disabled={busy || Boolean(accepted) || Boolean(submit.error)}
        options={(version.data?.policy?.restoreScopes ?? []).map((value) => ({
          value,
          label: t(value),
        }))}
        error={validation && !scope ? t('required') : undefined}
      />
      <TextAreaField
        label={t('reason')}
        value={reason}
        onChange={(value) => {
          setReason(value)
          resetPreview()
        }}
        required={required}
        disabled={busy || Boolean(accepted) || Boolean(submit.error)}
        error={
          validation && required && !reason.trim() ? t('required') : undefined
        }
      />
      {previewMutation.error && (
        <Failure error={previewMutation.error} onReload={reload} />
      )}
      {submit.error && (
        <>
          <Failure error={submit.error} onReload={reload} />
          {operationId && (
            <Receipt
              operationId={operationId}
              onNotFound={() => {
                resetPreview()
                reload()
              }}
              onAccepted={(receipt) => {
                if (receipt.result && 'diffs' in receipt.result) {
                  setAccepted(receipt.result)
                  void invalidateFresh(cache, { queryKey: ['workspace'] })
                }
              }}
            />
          )}
        </>
      )}
      {preview && (
        <>
          <p>
            {t('count')}: {preview.diffs.length}
          </p>
          <ProposalDetails proposal={accepted ?? preview} />
        </>
      )}
      {accepted && (
        <>
          <p role="status">{t('restoreSubmitted')}</p>
          <Link to={`/approvals?proposal=${accepted.id}`}>
            {t('viewRequest')}
          </Link>
        </>
      )}
    </Dialog>
  )
}
