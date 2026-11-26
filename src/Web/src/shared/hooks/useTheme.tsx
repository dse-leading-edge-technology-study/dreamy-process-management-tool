import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  applyTheme,
  readTheme,
  saveTheme,
  type ThemePreference,
} from '../lib/theme'

const ThemeContext = createContext<{
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
} | null>(null)
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, updateTheme] = useState(readTheme)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      applyTheme(theme, media.matches)
    }
    update()
    if (theme !== 'system') return
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])
  const setTheme = useCallback((value: ThemePreference) => {
    saveTheme(value)
    updateTheme(value)
  }, [])
  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme requires ThemeProvider')
  return context
}
