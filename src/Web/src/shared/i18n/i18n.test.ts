import { afterEach, describe, expect, it } from 'vitest'
import { getLocale, i18n, registerNamespace } from './index'

afterEach(async () => {
  await i18n.changeLanguage('ja')
})
describe('locale resources', () => {
  it('uses feature namespaces with Japanese fallback for missing English', async () => {
    registerNamespace('example', {
      ja: { label: '日本語', missing: '未翻訳' },
      en: { label: 'English' },
    })
    await i18n.changeLanguage('en')
    expect(i18n.t('label', { ns: 'example' })).toBe('English')
    expect(i18n.t('missing', { ns: 'example' })).toBe('未翻訳')
    expect(getLocale()).toBe('en-US')
    await i18n.changeLanguage('ja')
    expect(getLocale()).toBe('ja-JP')
  })
})
