import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ConfiguredException } from '../../shared/api'
import { i18n } from '../../shared/i18n'
import { ConfiguredExceptionsEditor } from './ConfiguredExceptions'
afterEach(cleanup)
it('edits configured actual-release exceptions with API defaults and explicit scoped approval flags', async () => {
  await i18n.changeLanguage('en')
  const changed = vi.fn()
  function Harness() {
    const [rows, setRows] = useState<ConfiguredException[]>([])
    return (
      <ConfiguredExceptionsEditor
        exceptions={rows}
        defaults={{
          operation: 'actual-release',
          enabled: false,
          approvalRequired: true,
          reasonRequired: true,
        }}
        roles={[{ code: 'planner', names: { ja: '計画', en: 'Planner' } }]}
        projects={[{ id: 'project1', names: { ja: '案件', en: 'Project' } }]}
        processTypes={[{ id: 'work', names: { ja: '作業', en: 'Work' } }]}
        disabled={false}
        onChange={(value) => {
          changed(value)
          setRows(value)
        }}
      />
    )
  }
  render(<Harness />)
  fireEvent.click(
    screen.getByRole('button', { name: 'Add configured exception' }),
  )
  expect(screen.getByLabelText('Approval required 1')).toBeChecked()
  fireEvent.change(screen.getByLabelText(/Exception code 1/), {
    target: { value: 'release-reviewed' },
  })
  fireEvent.change(screen.getByLabelText(/Japanese exception name 1/), {
    target: { value: '確認済み解除' },
  })
  fireEvent.click(screen.getByLabelText('Enabled 1'))
  fireEvent.click(screen.getByLabelText('Planner'))
  fireEvent.click(screen.getByLabelText('Project'))
  fireEvent.click(screen.getByLabelText('Work'))
  fireEvent.click(screen.getByLabelText('Approval required 1'))
  expect(changed.mock.lastCall![0][0]).toMatchObject({
    code: 'release-reviewed',
    operation: 'actual-release',
    enabled: true,
    approvalRequired: false,
    reasonRequired: true,
    roleIds: ['planner'],
    projectIds: ['project1'],
    processTypeIds: ['work'],
  })
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove configured exception 1' }),
  )
  expect(changed.mock.lastCall![0]).toEqual([])
})
