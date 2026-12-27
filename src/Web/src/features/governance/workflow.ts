import type { Change, WorkspaceApi } from '../../shared/api'

export function decideProposal(
  api: WorkspaceApi,
  proposal: Change,
  decision: 'approve' | 'return',
  reason: string,
  idempotencyKey?: string,
  confirmedProjectVersion?: number,
) {
  return api.decideChange({
    ...(decision === 'approve' &&
      confirmedProjectVersion !== undefined && { confirmedProjectVersion }),
    changeId: proposal.id,
    version: proposal.version,
    decision,
    reason: reason.trim(),
    idempotencyKey,
  })
}

export function requestRestore(
  api: WorkspaceApi,
  preview: Change,
  reason: string,
  idempotencyKey: string,
) {
  return api.submitChange({
    previewId: preview.id,
    reason: reason.trim(),
    idempotencyKey,
  })
}
