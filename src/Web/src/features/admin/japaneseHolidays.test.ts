import { expect, it } from 'vitest'
import { holidayYears, japaneseHolidays } from './japaneseHolidays'

it.each([
  [
    2022,
    '01-01 01-10 02-11 02-23 03-21 04-29 05-03 05-04 05-05 07-18 08-11 09-19 09-23 10-10 11-03 11-23',
  ],
  [
    2023,
    '01-01 01-02 01-09 02-11 02-23 03-21 04-29 05-03 05-04 05-05 07-17 08-11 09-18 09-23 10-09 11-03 11-23',
  ],
  [
    2024,
    '01-01 01-08 02-11 02-12 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-15 08-11 08-12 09-16 09-22 09-23 10-14 11-03 11-04 11-23',
  ],
  [
    2025,
    '01-01 01-13 02-11 02-23 02-24 03-20 04-29 05-03 05-04 05-05 05-06 07-21 08-11 09-15 09-23 10-13 11-03 11-23 11-24',
  ],
  [
    2026,
    '01-01 01-12 02-11 02-23 03-20 04-29 05-03 05-04 05-05 05-06 07-20 08-11 09-21 09-22 09-23 10-12 11-03 11-23',
  ],
  [
    2027,
    '01-01 01-11 02-11 02-23 03-21 03-22 04-29 05-03 05-04 05-05 07-19 08-11 09-20 09-23 10-11 11-03 11-23',
  ],
] as const)('matches the published dates for %i in order', (year, expected) => {
  expect(holidayYears).toContain(year)
  const holidays = japaneseHolidays(year)
  expect(holidays.map(({ date }) => date)).toEqual(
    expected.split(' ').map((day) => `${year}-${day}`),
  )
  expect(holidays.every(({ names }) => names.ja && names.en)).toBe(true)
})

it('skips consecutive holidays in May and includes the September bridge in 2026', () => {
  const holidays = japaneseHolidays(2026)
  expect(holidays).toContainEqual({
    date: '2026-05-06',
    names: { ja: '振替休日', en: 'Substitute holiday' },
  })
  expect(holidays).toContainEqual({
    date: '2026-09-22',
    names: { ja: '国民の休日', en: "Citizens' holiday" },
  })
})

it('does not project dates beyond the published calendar', () => {
  expect(japaneseHolidays(Math.max(...holidayYears) + 1)).toEqual([])
})
