import { useEffect, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nextProvider } from 'react-i18next'
import { I18nProvider as AriaI18nProvider } from 'react-aria-components'
import { i18n, useTranslation } from '../shared/i18n'
import { ThemeProvider } from '../shared/hooks'
import '../shared/styles/global.css'

export function AppProviders({
  children,
  queryClient,
}: {
  children: ReactNode
  queryClient?: QueryClient
}) {
  const { i18n: translations } = useTranslation('common')
  const locale = translations.resolvedLanguage === 'en' ? 'en-US' : 'ja-JP'
  const [client] = useState(
    () =>
      queryClient ??
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  )
  useEffect(() => {
    document.documentElement.lang = translations.resolvedLanguage ?? 'ja'
  }, [translations.resolvedLanguage])
  return (
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <AriaI18nProvider locale={locale}>
          <ThemeProvider>{children}</ThemeProvider>
        </AriaI18nProvider>
      </I18nextProvider>
    </QueryClientProvider>
  )
}
