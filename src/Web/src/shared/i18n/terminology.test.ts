import { afterEach, describe, expect, it } from 'vitest'
import {
  applyTerminology,
  defaultTerminology,
  i18n,
  projectTerms,
} from './index'

afterEach(async () => {
  applyTerminology(defaultTerminology)
  await i18n.changeLanguage('ja')
})
const construction = {
  version: 2,
  ja: { project: '工事' },
  en: { project: 'Construction', projects: 'Constructions' },
}
describe('company terminology', () => {
  it('interpolates the default project term in both languages', async () => {
    expect(i18n.t('common:projects')).toBe('案件一覧')
    expect(i18n.t('common:disabledReasons.project')).toBe(
      '案件を選択してください。',
    )
    await i18n.changeLanguage('en')
    expect(i18n.t('common:projects')).toBe('Projects')
    expect(i18n.t('common:disabledReasons.project')).toBe(
      'Select a project first.',
    )
  })
  it('applies the configured term to every message and identifier label', async () => {
    applyTerminology(construction)
    expect(i18n.t('common:projects')).toBe('工事一覧')
    expect(i18n.t('projects:code')).toBe('工事番号')
    await i18n.changeLanguage('en')
    expect(i18n.t('common:projects')).toBe('Constructions')
    expect(i18n.t('projects:code')).toBe('Construction number')
    expect(i18n.t('common:disabledReasons.project')).toBe(
      'Select a construction first.',
    )
  })
  it('resolves the term for the requested language, not the active one', () => {
    applyTerminology(construction)
    expect(i18n.getFixedT('en', 'common')('projects')).toBe('Constructions')
    expect(i18n.getFixedT('ja', 'common')('projects')).toBe('工事一覧')
    expect(projectTerms('en')).toMatchObject({
      Project: 'Construction',
      projects: 'constructions',
    })
  })
  it('notifies subscribers so rendered screens update', () => {
    const events: string[] = []
    const listener = () => events.push('changed')
    i18n.on('terminologyChanged', listener)
    applyTerminology(construction)
    i18n.off('terminologyChanged', listener)
    expect(events).toEqual(['changed'])
  })
})
