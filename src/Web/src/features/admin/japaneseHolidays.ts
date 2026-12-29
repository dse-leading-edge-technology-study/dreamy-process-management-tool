import type { LocalizedName } from '../../shared/api'
import { addDays, toUTCDate } from '../../shared/lib/dateOnly'

// Use only published March and September equinox dates. Check each new year
// against the Cabinet Office calendar for any one-off changes to the rules.
// https://eco.mtk.nao.ac.jp/koyomi/yoko/index.html
// https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const equinoxes = new Map<number, [march: number, september: number]>([
  [2022, [21, 23]],
  [2023, [21, 23]],
  [2024, [20, 22]],
  [2025, [20, 23]],
  [2026, [20, 23]],
  [2027, [21, 23]],
])

export const holidayYears = [...equinoxes.keys()]

export function japaneseHolidays(year: number) {
  const days = equinoxes.get(year)
  if (!days) return []
  const [march, september] = days
  function monday(month: string, week: number) {
    const first = `${year}-${month}-01`
    const offset = (8 - toUTCDate(first).getUTCDay()) % 7
    return addDays(first, offset + (week - 1) * 7)
  }
  const national = new Map<string, LocalizedName>()
  function add(date: string, ja: string, en: string) {
    national.set(date, { ja, en })
  }
  add(`${year}-01-01`, '元日', "New Year's Day")
  add(monday('01', 2), '成人の日', 'Coming of Age Day')
  add(`${year}-02-11`, '建国記念の日', 'National Foundation Day')
  add(`${year}-02-23`, '天皇誕生日', "Emperor's Birthday")
  add(`${year}-03-${march}`, '春分の日', 'Vernal Equinox Day')
  add(`${year}-04-29`, '昭和の日', 'Showa Day')
  add(`${year}-05-03`, '憲法記念日', 'Constitution Memorial Day')
  add(`${year}-05-04`, 'みどりの日', 'Greenery Day')
  add(`${year}-05-05`, 'こどもの日', "Children's Day")
  add(monday('07', 3), '海の日', 'Marine Day')
  add(`${year}-08-11`, '山の日', 'Mountain Day')
  add(monday('09', 3), '敬老の日', 'Respect for the Aged Day')
  add(`${year}-09-${september}`, '秋分の日', 'Autumnal Equinox Day')
  add(monday('10', 2), 'スポーツの日', 'Sports Day')
  add(`${year}-11-03`, '文化の日', 'Culture Day')
  add(`${year}-11-23`, '勤労感謝の日', 'Labor Thanksgiving Day')

  // Only national holidays trigger additional days off under Article 3.
  const holidays = new Map(national)
  for (const date of national.keys()) {
    const next = addDays(date, 1)
    if (toUTCDate(date).getUTCDay() === 0) {
      let substitute = next
      while (national.has(substitute)) substitute = addDays(substitute, 1)
      holidays.set(substitute, { ja: '振替休日', en: 'Substitute holiday' })
    }
    if (!holidays.has(next) && national.has(addDays(date, 2))) {
      holidays.set(next, { ja: '国民の休日', en: "Citizens' holiday" })
    }
  }
  return [...holidays]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, names]) => ({ date, names }))
}
