import type { ReactNode } from 'react'
import { useDisplayPreferences } from '../shared/hooks'
import { DateFormatContext } from '../shared/ui/dateFormatContext'

export function PreferenceDateFormatProvider({
  children,
}: {
  children: ReactNode
}) {
  const { dateFormat } = useDisplayPreferences()
  return (
    <DateFormatContext.Provider value={dateFormat}>
      {children}
    </DateFormatContext.Provider>
  )
}
