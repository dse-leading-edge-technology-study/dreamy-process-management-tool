import type { SubmitChangeInput } from '../../shared/api'

export function previewMatches<T extends object>(
  preview: { input: T } | null,
  input: T,
): boolean {
  return (
    preview !== null && JSON.stringify(preview.input) === JSON.stringify(input)
  )
}

export function applyRequest(
  previewId: string,
  reason: string,
  idempotencyKey: string,
): SubmitChangeInput {
  return { previewId, reason, idempotencyKey }
}
