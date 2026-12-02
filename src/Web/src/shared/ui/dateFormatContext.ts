import { createContext } from 'react'
import type { DateFormat } from '../lib/dateOnly'

export const DateFormatContext = createContext<DateFormat>('yyyy-MM-dd')
