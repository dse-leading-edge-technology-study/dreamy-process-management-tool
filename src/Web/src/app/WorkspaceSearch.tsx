import { useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  BriefcaseBusiness,
  FileText,
  ListTree,
  Network,
  Search,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import {
  useApi,
  type SearchTarget,
  type User,
  type WorkspaceSearchItem,
} from '../shared/api'
import { useDebouncedCallback, useDisplayPreferences } from '../shared/hooks'
import { registerNamespace, useTranslation } from '../shared/i18n'
import { Button, Drawer, EmptyState, ErrorState, Field } from '../shared/ui'
import styles from './workspaceSearch.module.css'

registerNamespace('workspaceSearch', {
  ja: {
    title: '全{{project}}を検索',
    keyword: '番号・名前・顧客・文書名・資源',
    example: '例：工程番号、受注番号、生産番号',
    recent: '最近開いた項目',
    projects: '{{project}}',
    processes: '工程',
    jobs: '文書',
    resources: '資源',
    orderNumber: '受注番号',
    productionNumber: '生産番号',
    customer: '顧客',
    empty: '一致する項目がありません。別の言葉で検索してください。',
    noHistory: '最近開いた項目はありません。',
    more: 'さらに表示',
  },
  en: {
    title: 'Search all {{projects}}',
    keyword: 'Number, name, customer, document or resource',
    example: 'Try a process, order or production number',
    recent: 'Recently opened',
    projects: '{{Projects}}',
    processes: 'Processes',
    jobs: 'Documents',
    resources: 'Resources',
    orderNumber: 'Order number',
    productionNumber: 'Production number',
    customer: 'Customer',
    empty: 'No matches. Try another search term.',
    noHistory: 'No recently opened items.',
    more: 'Show more',
  },
})

const icons = {
  projects: BriefcaseBusiness,
  processes: ListTree,
  jobs: FileText,
  resources: Network,
}
const pageSize = 8

function targetUrl(item: WorkspaceSearchItem, jobsSearch: string) {
  const id = encodeURIComponent(item.id)
  switch (item.resource) {
    case 'projects':
      return `/projects/${id}`
    case 'processes':
      return `/projects/${encodeURIComponent(item.project!.id)}/processes/${id}`
    case 'resources':
      return `/resources?resourceId=${id}`
    case 'jobs': {
      const current = new URLSearchParams(jobsSearch)
      const projectId = item.project!.id
      // Same-project details open over the existing filtered list and cursor.
      const params =
        current.get('projectId') === projectId
          ? current
          : new URLSearchParams({ projectId })
      params.set('jobId', item.id)
      return `/jobs?${params}`
    }
  }
}

function SearchDrawer({
  user,
  recent,
  close,
}: {
  user: User
  recent: SearchTarget[]
  close: () => void
}) {
  const { t } = useTranslation('workspaceSearch')
  const { language, formatNumber } = useDisplayPreferences()
  const { pathname, search } = useLocation()
  const jobsSearch = pathname === '/jobs' ? search : ''
  const api = useApi()
  const [text, setText] = useState('')
  const [keyword, setKeyword] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const firstNewResult = useRef<number | null>(null)
  const [schedule] = useDebouncedCallback(setKeyword, 200)
  const input = { keyword, limit, recent: keyword ? undefined : recent }
  const pending = text.trim() !== keyword
  const result = useQuery({
    queryKey: [
      'workspace',
      'search',
      user.id,
      user.roles,
      user.projectIds,
      input,
    ],
    queryFn: ({ signal }) => api.searchWorkspace(input, signal),
    enabled: !pending,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  })
  return (
    <Drawer open title={t('title')} onClose={close}>
      <Field
        autoFocus
        type="search"
        autoComplete="off"
        label={t('keyword')}
        placeholder={t('example')}
        value={text}
        onChange={(value) => {
          firstNewResult.current = null
          setText(value)
          setLimit(pageSize)
          schedule(value.trim())
        }}
      />
      {pending || result.isPending || result.isFetching ? (
        <p role="status">{t('common:loading')}</p>
      ) : result.isError ? (
        <ErrorState onRetry={() => void result.refetch()} />
      ) : result.data.length === 0 ? (
        <EmptyState title={t(keyword ? 'empty' : 'noHistory')} />
      ) : (
        <div className={styles.results}>
          {result.data.map((group) => (
            <section key={group.kind} aria-label={t(group.kind)}>
              <h3>
                {t(group.kind)} <span>{formatNumber(group.total)}</span>
              </h3>
              {group.items.map((item, index) => {
                const Icon = icons[item.resource]
                return (
                  <Link
                    key={`${item.resource}:${item.id}`}
                    to={targetUrl(item, jobsSearch)}
                    ref={(link) => {
                      if (link && index === firstNewResult.current) {
                        firstNewResult.current = null
                        link.focus()
                      }
                    }}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>
                      <strong>{item.names[language] || item.names.ja}</strong>
                      <small>
                        {[
                          group.kind === 'recent' && t(item.resource),
                          item.code,
                          item.project &&
                            (item.project.names[language] ||
                              item.project.names.ja),
                          item.match &&
                            `${t(item.match.field)}: ${item.match.value}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                  </Link>
                )
              })}
            </section>
          ))}
          {result.data.some((group) => group.total > group.items.length) && (
            <Button
              onClick={() => {
                firstNewResult.current = limit
                setLimit(limit + pageSize)
              }}
            >
              {t('more')}
            </Button>
          )}
        </div>
      )}
    </Drawer>
  )
}

function currentTarget(
  path: string,
  search: string,
  projectId?: string,
  processId?: string,
): SearchTarget | undefined {
  const params = new URLSearchParams(search)
  const resourceId = params.get('resourceId')
  const jobId = params.get('jobId')
  if (path === '/resources' && resourceId)
    return { resource: 'resources', id: resourceId }
  if (path === '/jobs' && jobId) return { resource: 'jobs', id: jobId }
  if (processId && processId !== 'new')
    return { resource: 'processes', id: processId }
  if (projectId) return { resource: 'projects', id: projectId }
}

export function WorkspaceSearch({ user }: { user: User }) {
  const { t } = useTranslation('workspaceSearch')
  const location = useLocation()
  const { id, processId } = useParams()
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState<SearchTarget[]>([])
  const [previous, setPrevious] = useState<string>()
  // Register only completed navigations, so cancelled unsaved-change prompts are ignored.
  if (previous !== location.key) {
    setPrevious(location.key)
    setOpen(false)
    const target = currentTarget(
      location.pathname,
      location.search,
      id,
      processId,
    )
    if (target)
      setRecent(
        [
          target,
          ...recent.filter(
            (row) => row.resource !== target.resource || row.id !== target.id,
          ),
        ].slice(0, pageSize),
      )
  }
  return (
    <>
      <Button
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-label={t('title')}
        title={t('title')}
        onClick={() => setOpen(true)}
      >
        <Search size={16} aria-hidden="true" />
        <span>{t('title')}</span>
      </Button>
      {open && (
        <SearchDrawer
          user={user}
          recent={recent}
          close={() => setOpen(false)}
        />
      )}
    </>
  )
}
