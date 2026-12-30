import { Select } from '@/components/ui/select'
import { AnimatePresence } from 'motion/react'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Files } from 'lucide-react'
import { can, date, statuses, t, types, useData } from './core'
import { Dialog, Load, Pager, SearchBox } from './ui'
import { useNavigate, useLocation } from 'react-router-dom'
import { Visibility } from './ui'
const size = 10
export default function Publications({ user, kind, title }) {
  const tabs = {
    '': t('Alle', 'All'),
    draft: t('Entwürfe', 'Drafts'),
    published: statuses.published,
    archived: statuses.archived,
  }
  const add = t('Neuer Inhalt', 'New content')
  const [filters, set] = useState({
    type: kind,
    language: '',
    search: '',
    status: '',
    sort: '-updated_at',
    page: 0,
  })
  const [choose, menu] = useState(false)
  const navigate = useNavigate(),
    location = useLocation()
  function edit(item) {
    navigate(
      (item.id ? '/editor/' + item.id : '/new/' + item.type) + '/' + encodeURIComponent(item.language),
      { state: { from: location.pathname } },
    )
  }
  const readable = Object.keys(types).filter((k) => can(user, k + '.read'))
  const writable = Object.keys(types).filter((k) => can(user, k + '.create') && (!kind || k === kind))
  const { page, ...params } = filters
  const filter = (values) => set({ ...filters, page: 0, ...values })
  const query = new URLSearchParams({ limit: size, offset: page * size })
  for (const [k, v] of Object.entries(params)) if (v) query.set(k, v)
  const languages = useData('languages')
  const viewable = kind ? readable.includes(kind) : !!readable.length
  const list = useData(viewable ? 'publications?' + query : null, 150)
  const langs = languages.data?.items || []
  function start(type) {
    menu(false)
    edit({ type, language: filters.language || langs.find((l) => l.is_default)?.code || langs[0]?.code })
  }
  return (
    <>
      <header>
        <h1>{title}</h1>
        {!!writable.length && (
          <Button
            size="lg"
            disabled={!langs.length}

            onClick={() => (writable.length === 1 ? start(writable[0]) : menu(true))}
          >
            <Plus />
            {add}
            {writable.length > 1 && <ChevronDown />}
          </Button>
        )}
      </header>
      <Load source={languages}>
        {!langs.length && <p>{t('Keine aktive Sprache vorhanden.', 'No active language available.')}</p>}
      </Load>
      <AnimatePresence>
        {choose && (
          <Dialog title={add} close={() => menu(false)}>
            {writable.map((k) => (
              <button key={k} className="entry" onClick={() => start(k)}>
                {types[k]}
                <ChevronRight />
              </button>
            ))}
          </Dialog>
        )}
      </AnimatePresence>
      {viewable && (
        <>
          <div className="tabs">
            {Object.entries(tabs).map(([k, v]) => (
              <button key={k} aria-pressed={params.status === k} onClick={() => filter({ status: k })}>
                {v}
              </button>
            ))}
          </div>
          <div className="filters">
            <SearchBox
              label={t('Inhalte suchen', 'Search content')}
              value={params.search}
              onChange={(search) => filter({ search })}
            />
            {!kind && (
              <Select
                label={t('Typ', 'Type')}
                value={params.type}
                onChange={(type) => filter({ type })}
                options={[['', t('Typ', 'Type')], ...readable.map((k) => [k, types[k]])]}
              />
            )}
            <Select
              label={t('Sprache', 'Language')}
              value={params.language}
              onChange={(language) => filter({ language })}
              options={[['', t('Sprache', 'Language')], ...langs.map((l) => [l.code, l.native_name])]}
            />
          </div>
          <div className="listing heading">
            <span>{t('Titel', 'Title')}</span>
            <span>Status</span>
            <span>{t('Sprachen', 'Languages')}</span>
            <button
              className="icon"
              onClick={() =>
                filter({ sort: params.sort.startsWith('-') ? 'updated_at' : '-updated_at' })
              }
            >
              {t('Geändert', 'Updated')}
              {params.sort.startsWith('-') ? <ArrowDown /> : <ArrowUp />}
            </button>
          </div>
          <Load source={list}>
            {list.data?.items.map((pub) => {
              const preferred = params.language || langs.find((l) => l.is_default)?.code
              const tr =
                pub.translations.find((l) => l.language_code === preferred) ||
                pub.translations.find((l) =>
                  l.title.toLowerCase().includes(params.search.toLowerCase()),
                ) ||
                pub.translations[0]
              return (
                <button
                  key={pub.id}
                  className="listing"
                  onClick={() => edit({ ...pub, language: tr?.language_code })}
                >
                  <span>
                    <strong>{tr?.title || '#' + pub.id}</strong>
                    <small>{types[pub.type]}</small>
                  </span>
                  <span className={'status ' + pub.status}>{statuses[pub.status]}</span>
                  <span className="badges">
                    {pub.translations.map((l) => (
                      <Visibility
                        key={l.id}
                        row={l}
                        active={langs.some((lang) => lang.code === l.language_code)}
                      />
                    ))}
                  </span>
                  <small>{date(pub.updated_at)}</small>
                  <ChevronRight />
                </button>
              )
            })}
            {list.data?.items.length === 0 && (
              <div className="empty">
                <Files />
                <h2>
                  {params.search || params.status || params.language || params.type !== kind
                    ? t('Keine Treffer', 'No matches')
                    : t('Noch keine Inhalte', 'No content yet')}
                </h2>
                {page > 0 && (
                  <Button variant="outline" onClick={() => filter({})}>
                    {t('Erste Seite', 'First page')}
                  </Button>
                )}
              </div>
            )}
            <Pager
              page={page}
              size={size}
              total={list.data?.total}
              setPage={(page) => set({ ...filters, page })}
            />
          </Load>
        </>
      )}
    </>
  )
}
