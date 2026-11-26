import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../../app/AppProviders'
import { i18n, useTranslation } from './index'

const namespaces = [
  ['projects', 'プロジェクト', 'Projects'],
  ['summary', 'サマリー', 'Summary'],
  ['myWork', '自分の作業', 'My work'],
  ['settings', '個人設定', 'Settings'],
  ['signIn', 'サインイン', 'Sign in'],
  ['wbs', 'WBS・簡易計画', 'WBS & simple planning'],
  ['generation', '工程生成', 'Process generation'],
  ['capacity', '資源負荷', 'Resource capacity'],
  ['processes', '工程一覧・ガント', 'Processes & Gantt'],
  ['processDetail', '工程詳細', 'Process details'],
  ['admin', 'マスタ・権限管理', 'Master data and permissions'],
  ['integrations', '連携管理', 'Integrations'],
  ['documents', '文書・添付', 'Documents / attachments'],
  ['jobs', '取込・出力', 'Import / export'],
  ['alerts', '警告センター', 'Alert center'],
  ['approvals', '承認一覧', 'Approvals'],
  ['versions', '版管理', 'Versions'],
]

function NamespaceHeading({ namespace }: { namespace: string }) {
  const { t } = useTranslation(namespace)
  return <h2>{t('title')}</h2>
}
function WbsControls() {
  const { t } = useTranslation('wbs')
  return (
    <>
      <button>{t('add')}</button>
      <span>{t('code')}</span>
      <span>{t('progress')}</span>
      <p>入力した案件名 / Project 42</p>
    </>
  )
}

afterEach(async () => {
  await i18n.changeLanguage('ja')
})
describe('real application locale bootstrap', () => {
  it('registers actual page and feature message modules before initial rendering', () => {
    render(
      <AppProviders>
        {namespaces.map(([namespace]) => (
          <NamespaceHeading key={namespace} namespace={namespace} />
        ))}
        <WbsControls />
      </AppProviders>,
    )
    namespaces.forEach(([, japanese]) =>
      expect(screen.getByRole('heading', { name: japanese })).toBeVisible(),
    )
    expect(screen.getByRole('button', { name: 'タスクを追加' })).toBeVisible()
    expect(screen.getByText('WBS番号')).toBeVisible()
    expect(screen.getByText('進捗率（%）')).toBeVisible()
    expect(screen.getByText('入力した案件名 / Project 42')).toBeVisible()
  })
  it('switches all registered namespaces without translating user-authored text', async () => {
    render(
      <AppProviders>
        {namespaces.map(([namespace]) => (
          <NamespaceHeading key={namespace} namespace={namespace} />
        ))}
        <WbsControls />
      </AppProviders>,
    )
    await act(async () => {
      await i18n.changeLanguage('en')
    })
    namespaces.forEach(([, , english]) =>
      expect(screen.getByRole('heading', { name: english })).toBeVisible(),
    )
    expect(screen.getByRole('button', { name: 'Add task' })).toBeVisible()
    expect(screen.getByText('入力した案件名 / Project 42')).toBeVisible()
  })
})
