import { describe, expect, it } from 'vitest'
import { i18n } from '../../shared/i18n'
import { formatPreferenceDate } from '../../shared/lib/dateOnly'
import { describeOutputConditions } from './describeOutputConditions'

describe.each(['ja', 'en'] as const)(
  'selected condition values (%s)',
  (locale) => {
    it('retains zero, false and unset filters while excluding default transport settings', () => {
      const entries = describeOutputConditions(
        {
          projectId: 'internal-project',
          cursor: 'internal-cursor',
          sort: 'order',
          direction: 'asc',
          limit: 1000,
          endDate: '2026-11-02',
          includeDeleted: true,
          conditions: [
            { field: 'effort', operator: 'gte', value: 0 },
            { field: 'fixed', operator: 'eq', value: false },
            { field: 'description', operator: 'empty', value: null },
            { field: 'projectId', operator: 'eq', value: 'internal-project' },
          ],
        },
        {
          projectNames: [],
          format: 'csv',
          scope: 'template',
          t: i18n.getFixedT(locale, 'jobs'),
          formatDate: (value) => formatPreferenceDate(value, 'dd/MM/yyyy'),
        },
      )
      expect(entries.find((entry) => entry.key === 'project')?.value).toBe(
        locale === 'ja' ? '未記録' : 'Not recorded',
      )
      expect(entries.find((entry) => entry.key === 'end')?.value).toBe(
        '02/11/2026',
      )
      expect(entries.find((entry) => entry.key === 'condition-0')?.value).toBe(
        locale === 'ja' ? '以上 0' : 'at least 0',
      )
      expect(entries.find((entry) => entry.key === 'condition-1')?.value).toBe(
        locale === 'ja' ? '等しい いいえ' : 'equals No',
      )
      expect(entries.find((entry) => entry.key === 'condition-2')?.value).toBe(
        locale === 'ja' ? '未設定' : 'not set',
      )
      expect(entries.map((entry) => entry.value).join(' ')).not.toMatch(
        /internal-project|internal-cursor|1000|asc|order/,
      )
    })
  },
)
