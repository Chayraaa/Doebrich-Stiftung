import { Select } from '@/components/ui/select'
import { AnimatePresence } from 'motion/react'
import { Button } from '@/components/ui/button'
import { useState, useLayoutEffect } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Files } from 'lucide-react'
import { can, date, statuses, t, types, useData, name } from './core'
import { Dialog, Load, Pager, SearchBox, Visibility } from './ui'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  useReactTable,
  getExpandedRowModel,
  getCoreRowModel,
  flexRender,
  functionalUpdate,
} from '@tanstack/react-table'
import { FilterMenu, ColumnMenu, Chips } from './CatalogMenu'
import { labels, defaultSort, sizes, cleanFilters, split, catalogQuery } from './catalogFilters'
import './catalog.css'

const positions = new Map()
function useListScroll() {
  const [location] = useState(useLocation())
  useLayoutEffect(() => {
    const key = location.key
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    window.scrollTo(0, positions.get(key) ?? location.state?.scroll ?? 0)
    return () => {
      positions.set(key, window.scrollY)
      if (positions.size > 100) positions.delete(positions.keys().next().value)
      history.scrollRestoration = previous
    }
  }, [location])
}

function readView(key, defaults) {
  try {
    return {
      ...defaults,
      ...JSON.parse(localStorage.getItem(key)),
      title: true,
    }
  } catch {
    return defaults
  }
}

export default function Publications({ user, kind, title }) {
  const tabs = {
    '': t('Alle', 'All'),
    draft: t('Entwürfe', 'Drafts'),
    published: statuses.published,
    archived: statuses.archived,
  }
  const add = t('Neuer Inhalt', 'New content')
  const [choose, menu] = useState(false)
  const navigate = useNavigate(),
    location = useLocation()
  const raw = Object.fromEntries(new URLSearchParams(location.search))
  const readable = Object.keys(types).filter((k) => can(user, k + '.read'))
  const writable = Object.keys(types).filter(
    (k) => can(user, k + '.create') && (!kind || k === kind),
  )
  const viewable = kind ? readable.includes(kind) : !!readable.length
  const languages = useData('languages')
  const langs = languages.data?.items || []
  const options = useData(viewable ? 'editor-options?scope=catalog' : null)
  const ctx = {
    kind,
    user,
    langs,
    readable,
    options: options.data || {},
    users: options.data?.users || [],
  }
  const filters = cleanFilters(ctx, raw)
  const col = labels()
  if (kind) delete col.type
  if (kind && kind !== 'page') delete col.path
  const prefKey = 'publication-columns:' + user.id + ':' + (kind || 'all')
  const defaults = {
    type: false,
    created_at: false,
    published_at: false,
    author: false,
    editor: false,
    path: false,
  }
  const [visibility, setView] = useState(() => readView(prefKey, defaults))
  const sort = Object.hasOwn(col, raw.sort?.replace(/^-/, '') || '') ? raw.sort : defaultSort
  const sortId = sort.replace(/^-/, '')
  const size = sizes.includes(+raw.size) ? +raw.size : 10
  const page =
    Number.isInteger(+raw.page) && +raw.page > 0 && +raw.page <= Math.floor(2147483647 / size)
      ? +raw.page - 1
      : 0
  const status = Object.hasOwn(tabs, raw.status) ? raw.status : ''
  // The router defers location updates. Keep keystrokes synchronous while results load.
  const [search, setSearch] = useState(raw.search?.slice(0, 255) || '')
  const state = { search, status, sort, page, size }
  const list = useData(viewable ? catalogQuery(ctx, filters, state) : null, 180)
  const hierarchy = useData(viewable ? 'editor-options?scope=hierarchy' : null)
  const parents = new Map(hierarchy.data?.items?.map((p) => [p.id, p]))
  useListScroll()
  function update(patch = {}, next = filters) {
    const params = { ...state, page: 0, ...patch }
    const query = new URLSearchParams(next)
    for (const k of ['search', 'status']) if (params[k]) query.set(k, params[k])
    if (params.page) query.set('page', params.page + 1)
    if (params.size !== 10) query.set('size', params.size)
    if (params.sort !== defaultSort) query.set('sort', params.sort)
    navigate({ pathname: location.pathname, search: query.toString() }, { replace: true })
  }
  function edit(item) {
    positions.set(location.key, window.scrollY)
    navigate(
      (item.id ? '/editor/' + item.id : '/new/' + item.type) +
        '/' +
        encodeURIComponent(item.language),
      {
        state: {
          from: location.pathname + location.search,
          scroll: window.scrollY,
        },
      },
    )
  }
  function translation(pub) {
    const preferred =
      (filters.translation !== 'missing' && split(filters.languages)[0]) ||
      langs.find((l) => l.is_default)?.code ||
      'de'
    return (
      pub.translations.find((l) => l.language_code === preferred) ||
      [...pub.translations].sort((a, b) => a.language_code.localeCompare(b.language_code))[0]
    )
  }
  function saveView(next) {
    const view = functionalUpdate(next, visibility)
    setView(view)
    localStorage.setItem(prefKey, JSON.stringify(view))
    if (view[sortId] === false) update({ sort: defaultSort })
  }
  const visible = raw.sort ? { ...visibility, [sortId]: true } : visibility
  const cells = {
    title: (p) => (
      <span>
        <strong>{translation(p)?.title || '#' + p.id}</strong>
        {kind && kind !== p.type ? (
          <small>{types[p.type]}</small>
        ) : p.type === 'page' && !visible.path ? (
          <small>/{p.details.identifier?.replace(/^\//, '')}</small>
        ) : !kind && visible.type === false ? (
          <small>{types[p.type]}</small>
        ) : null}
      </span>
    ),
    type: (p) => types[p.type],
    path: (p) => (p.details.identifier ? '/' + p.details.identifier.replace(/^\//, '') : '—'),
    status: (p) => <span className={'status ' + p.status}>{statuses[p.status]}</span>,
    languages: (p) => (
      <span className="badges">
        {p.translations.map((l) => (
          <Visibility
            key={l.id}
            row={l}
            active={langs.some((lang) => lang.code === l.language_code)}
          />
        ))}
      </span>
    ),
    author: (p) => (p.author ? name(p.author) : '—'),
    editor: (p) => (p.editor ? name(p.editor) : '—'),
  }
  const columns = Object.entries(col).map(([id, header]) => ({
    id,
    header,
    accessorFn: (p) => p[id],
    enableHiding: id !== 'title',
    sortDescFirst: false,
    cell: ({ row }) =>
      cells[id] ? (
        cells[id](row.original)
      ) : (
        <small>{row.original[id] ? date(row.original[id]) : '—'}</small>
      ),
  }))
  const sorting = [{ id: sortId, desc: sort.startsWith('-') }]
  const pagination = { pageIndex: page, pageSize: size }
  // TanStack Table v8 exposes mutable accessors. Avoid memoizing its instance.
  // oxlint-disable-next-line react/incompatible-library
  const table = useReactTable({
    data: list.data?.items || [],
    columns,
    getSubRows: (p) => p.children,
    getExpandedRowModel: getExpandedRowModel(),
    getCoreRowModel: getCoreRowModel(),
    getRowId: (p) => String(p.id),
    manualSorting: true,
    manualPagination: true,
    manualFiltering: true,
    enableSortingRemoval: false,
    enableMultiSort: false,
    state: { columnVisibility: visible, sorting, pagination },
    rowCount: list.data?.total || 0,
    onColumnVisibilityChange: (next) => saveView(functionalUpdate(next, visible)),
    onSortingChange: (next) => {
      const [s] = functionalUpdate(next, sorting)
      update({ sort: (s.desc ? '-' : '') + s.id })
    },
    onPaginationChange: (next) => {
      const p = functionalUpdate(next, pagination)
      update({ page: p.pageIndex, size: p.pageSize })
    },
  })
  const selected = split(filters.kinds)
  const reset = () => {
    setSearch('')
    update({ search: '', status: '' }, {})
  }
  function start(type) {
    menu(false)
    edit({
      type,
      language:
        split(filters.languages)[0] || langs.find((l) => l.is_default)?.code || langs[0]?.code,
    })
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
        {!langs.length && (
          <p>{t('Keine aktive Sprache vorhanden.', 'No active language available.')}</p>
        )}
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
              <button key={k} aria-pressed={status === k} onClick={() => update({ status: k })}>
                {v}
              </button>
            ))}
          </div>
          <div className="filters catalog-tools">
            <SearchBox
              label={t('Inhalte suchen', 'Search content')}
              value={search}
              onChange={(value) => {
                setSearch(value)
                update({ search: value })
              }}
            />
            {!kind && (
              <Select
                label={col.type}
                value={selected.length === 1 ? selected[0] : ''}
                onChange={(kinds) => update({}, cleanFilters(ctx, { ...filters, kinds }))}
                options={[
                  [
                    '',
                    selected.length > 1 ? selected.length + ' ' + t('Typen', 'types') : col.type,
                  ],
                  ...readable.map((k) => [k, types[k]]),
                ]}
              />
            )}
            <FilterMenu ctx={ctx} filters={filters} apply={(next) => update({}, next)} />
            <ColumnMenu
              table={table}
              reset={() => {
                saveView(defaults)
                update({ sort: defaultSort })
              }}
            />
          </div>
          <Chips ctx={ctx} filters={filters} apply={(next) => update({}, next)} reset={reset} />
          <Load source={list}>
            {table.getCanSomeRowsExpand() && (
              <div className="tree-actions">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => table.toggleAllRowsExpanded(!table.getIsSomeRowsExpanded())}
                >
                  {table.getIsSomeRowsExpanded() ? <ChevronDown /> : <ChevronRight />}
                  {table.getIsSomeRowsExpanded()
                    ? t('Alle einklappen', 'Collapse all')
                    : t('Alle ausklappen', 'Expand all')}
                </Button>
              </div>
            )}
            <div className="catalog-scroll">
              <table className="catalog">
                <thead>
                  <tr>
                    {table.getHeaderGroups()[0].headers.map(({ column: c }) => (
                      <th
                        key={c.id}
                        aria-sort={
                          c.getIsSorted() === 'asc'
                            ? 'ascending'
                            : c.getIsSorted() === 'desc'
                              ? 'descending'
                              : 'none'
                        }
                      >
                        <button type="button" onClick={c.getToggleSortingHandler()}>
                          {c.columnDef.header}
                          {c.getIsSorted() &&
                            (c.getIsSorted() === 'asc' ? <ArrowUp /> : <ArrowDown />)}
                        </button>
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => {
                    const pub = row.original
                    const parent = parents.get(pub.parent_id)
                    const open = () =>
                      edit({
                        ...pub,
                        language: translation(pub)?.language_code,
                      })
                    return (
                      <tr key={row.id} onClick={open}>
                        {row.getVisibleCells().map((cell) => (
                          <td
                            key={cell.id}
                            data-column={cell.column.id}
                            data-label={cell.column.columnDef.header}
                          >
                            {cell.column.id === 'title' ? (
                              <div
                                className="tree-title"
                                style={{ paddingInlineStart: Math.min(row.depth, 5) * 18 }}
                              >
                                {row.depth > 0 && (
                                  <span className="tree-branch" aria-hidden="true" />
                                )}
                                {row.getCanExpand() && (
                                  <button
                                    type="button"
                                    className="tree-toggle"
                                    aria-label={
                                      translation(pub)?.title +
                                      ' · ' +
                                      pub.children.length +
                                      ' ' +
                                      t('Unterseiten', 'Subpages')
                                    }
                                    aria-expanded={row.getIsExpanded()}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      row.toggleExpanded()
                                    }}
                                  >
                                    <ChevronRight />
                                    {pub.children.length}
                                  </button>
                                )}
                                <div className="tree-label">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      open()
                                    }}
                                  >
                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                  </button>
                                  {parent && !row.depth && (
                                    <button
                                      className="tree-parent"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        edit({
                                          ...parent,
                                          language: Object.keys(parent.titles)[0],
                                        })
                                      }}
                                    >
                                      ↳ {parent.titles.de || Object.values(parent.titles)[0]}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              flexRender(cell.column.columnDef.cell, cell.getContext())
                            )}
                          </td>
                        ))}
                        <td>
                          <ChevronRight />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {list.data?.items.length === 0 && (
              <div className="empty">
                <Files />
                <h2>
                  {search || status || Object.keys(filters).length
                    ? t('Keine Treffer', 'No matches')
                    : t('Noch keine Inhalte', 'No content yet')}
                </h2>
                {page > 0 && (
                  <Button variant="outline" onClick={() => update()}>
                    {t('Erste Seite', 'First page')}
                  </Button>
                )}
              </div>
            )}
            <div className="catalog-pagination">
              <Select
                label={t('Einträge pro Seite', 'Entries per page')}
                value={size}
                options={sizes.map((n) => [n, n + t(' pro Seite', ' per page')])}
                onChange={(v) => update({ size: +v })}
              />
              <Pager
                page={page}
                size={size}
                total={list.data?.total}
                setPage={(p) => {
                  table.setPageIndex(p)
                  window.scrollTo(0, 0)
                }}
              />
            </div>
          </Load>
        </>
      )}
    </>
  )
}
