import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ApiError } from '../../shared/api'
import { i18n } from '../../shared/i18n'
import { ApiFeedback } from './ApiFeedback'

afterEach(async () => {
  cleanup()
  await i18n.changeLanguage('ja')
})

function error(status: number, code: string) {
  return new ApiError({
    type: `urn:workspace:${code}`,
    title: code,
    status,
    code,
    correlationId: 'private-correlation-id',
    errors: { name: ['名前はすでに使われています'] },
  })
}

describe('process API feedback', () => {
  it.each([
    [
      'duplicate-id',
      '同じ ID の項目がすでにあります。別の ID を指定してください。',
    ],
    [
      'invalid-transition',
      '現在の状態では操作できません。最新の状態を確認してください。',
    ],
    [
      'expired-preview',
      'プレビューの期限が切れました。もう一度プレビューしてください。',
    ],
    [
      'draft-approval-pending',
      '承認待ちの計画案があります。承認状況を確認してください。',
    ],
    [
      'draft-already-promoted',
      'この計画案はすでに反映されています。最新の状態を確認してください。',
    ],
  ])(
    'explains the %s conflict without exposing internal identifiers',
    async (code, message) => {
      await i18n.changeLanguage('ja')
      render(<ApiFeedback error={error(409, code)} />)

      expect(screen.getByRole('alert')).toHaveTextContent(message)
      expect(screen.queryByText(code)).not.toBeInTheDocument()
      expect(
        screen.queryByText(/private-correlation-id/),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'name: 名前はすでに使われています',
      )
      expect(
        screen.queryByText(
          '他の変更があります。入力を確認し、再取得してください。',
        ),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    [409, 'stale-change-set'],
    [412, 'version-conflict'],
  ])('shows the conflict guidance for status %s', async (status, code) => {
    await i18n.changeLanguage('ja')
    render(<ApiFeedback error={error(status, code)} />)

    expect(
      screen.getByText(
        '他の変更があります。入力を確認し、再取得してください。',
      ),
    ).toBeVisible()
    expect(screen.queryByText(code)).not.toBeInTheDocument()
    expect(screen.queryByText(/private-correlation-id/)).not.toBeInTheDocument()
  })

  it('uses preference-specific guidance for stale preference changes', async () => {
    await i18n.changeLanguage('ja')
    render(<ApiFeedback preference error={error(409, 'stale-change-set')} />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      '個人設定が別の場所で更新されたため、保存できませんでした。もう一度保存してください。',
    )
  })

  it('does not expose an unknown 409 code', async () => {
    await i18n.changeLanguage('ja')
    render(<ApiFeedback error={error(409, 'unknown-conflict')} />)

    expect(screen.getByText('保存できませんでした')).toBeVisible()
    expect(screen.queryByText('unknown-conflict')).not.toBeInTheDocument()
    expect(screen.queryByText(/private-correlation-id/)).not.toBeInTheDocument()
  })
})
