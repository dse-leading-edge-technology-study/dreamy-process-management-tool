import { describe, expect, it } from 'vitest'
import { previewMatches, applyRequest } from './generation'

describe('generation preview application', () => {
  it('requires a matching trial before apply and invalidates it when manual policy changes', () => {
    const values = {
      templateId: 'public-v2',
      policy: 'preserve-manual',
      startDate: '2026-11-26',
    }
    expect(previewMatches(null, values)).toBe(false)
    expect(previewMatches({ input: values }, values)).toBe(true)
    expect(
      previewMatches(
        { input: values },
        { ...values, policy: 'replace-generated' },
      ),
    ).toBe(false)
  })
  it('submits a preview id and idempotency key instead of canonical mutations', () => {
    expect(applyRequest('trial-1', 'Confirmed', 'operation-1')).toEqual({
      previewId: 'trial-1',
      reason: 'Confirmed',
      idempotencyKey: 'operation-1',
    })
  })
})
