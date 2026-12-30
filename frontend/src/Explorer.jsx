import { useLayoutEffect, useState, useRef } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTree } from '@headless-tree/react'
import { syncDataLoaderFeature, hotkeysCoreFeature } from '@headless-tree/core'
import { AnimatePresence } from 'motion/react'
import {
  Folder,
  FolderOpen,
  FileText,
  FileImage,
  FileVideo,
  FileArchive,
  FolderPlus,
  Upload,
  Trash2,
  List,
  LayoutGrid,
  Ellipsis,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
  Download,
  CloudUpload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { actions, api, can, date, groups, language, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load, SearchBox } from './ui'
import { useAsk } from './dialogs'
import { allows, contentUrl, fetchAccess, sendFile } from './explorerApi'
import { Access, Operation, Preview } from './ExplorerDialogs'
import './explorer.css'

const scrollPositions = new Map()

function useExplorerScroll() {
  const { key } = useLocation()
  // Restore after the API response, once the folder listing has mounted.
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    const position = scrollPositions.get(key)
    window.scrollTo(0, position?.page ?? 0)
    return () => {
      const saved = scrollPositions.get(key)
      scrollPositions.delete(key)
      scrollPositions.set(key, { ...saved, page: window.scrollY })
      if (scrollPositions.size > 100) scrollPositions.delete(scrollPositions.keys().next().value)
      window.history.scrollRestoration = previous
    }
  }, [key])
}

function FileIcon({ item }) {
  const type = item.mime_type || ''
  const Icon = item.folder
    ? Folder
    : type.startsWith('image/')
      ? FileImage
      : type.startsWith('video/')
        ? FileVideo
        : type === 'application/zip'
          ? FileArchive
          : FileText
  return <Icon className={item.folder ? 'drive-folder' : ''} />
}
function size(bytes) {
  if (bytes == null) return ''
  const i = Math.min(3, Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)))
  return (
    (bytes / 1024 ** i).toLocaleString(language, { maximumFractionDigits: 1 }) +
    ' ' +
    ['B', 'KB', 'MB', 'GB'][i]
  )
}
function Folders({ items, current, open, drop, expanded }) {
  const { key } = useLocation()
  const container = useRef(null)
  const folders = items.filter((i) => i.folder && !i.deleted)
  const children = new Map()
  const byId = new Map()
  for (const n of folders) {
    byId.set(n.id, n)
    const parent = n.parent_id || 'virtual'
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(n.id)
  }
  const tree = useTree({
    rootItemId: 'virtual',
    initialState: { expandedItems: [...new Set(['root', ...expanded])] },
    getItemName: (item) => item.getItemData().name,
    isItemFolder: (item) => children.has(item.getId()),
    dataLoader: {
      getItem: (id) => byId.get(id) || { id, name: groups.explorer },
      getChildren: (id) => children.get(id) || [],
    },
    onPrimaryAction: (item) => open(item.getId()),
    features: [syncDataLoaderFeature, hotkeysCoreFeature],
  })
  const rows = tree.getItems()
  const ready = rows.length > 1
  useLayoutEffect(() => {
    if (!ready) return
    const element = container.current.querySelector('.drive-tree')
    element.scrollTop = scrollPositions.get(key)?.tree ?? 0
    return () => {
      scrollPositions.set(key, { ...scrollPositions.get(key), tree: element.scrollTop })
    }
  }, [key, ready])
  return (
    <div ref={container}>
      <div {...tree.getContainerProps(groups.explorer)} className="drive-tree">
        {rows.map((item) => {
          const n = item.getItemData()
          return (
            <button
              key={n.id}
              {...item.getProps()}
              {...drop(n)}
              style={{ paddingInlineStart: 8 + item.getItemMeta().level * 14 }}
              aria-current={current === n.id ? 'page' : undefined}
            >
              <ChevronRight
                className={!item.isFolder() ? 'invisible' : item.isExpanded() ? 'rotate-90' : ''}
              />
              {current === n.id ? <FolderOpen /> : <Folder />}
              <span className="truncate">{n.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function Explorer({ user }) {
  const source = useData('explorer')
  return (
    <Load source={source}>
      {source.data && <Browser user={user} data={source.data} refresh={source.refresh} />}
    </Load>
  )
}
function Browser({ data, user, refresh }) {
  useExplorerScroll()
  const { folderId } = useParams()
  const navigate = useNavigate()
  const ask = useAsk()
  const askFile = useRef(null)
  const replace = useRef(null)
  const [query, search] = useState('')
  const [grid, view] = useState(localStorage.explorerView === 'grid')
  const [sort, order] = useState('name')
  const [selected, select] = useState([])
  const [modal, show] = useState(null)
  const [progress, report] = useState(null)
  const [hover, highlight] = useState('')
  const { busy, run, error, clear } = useTask()
  const items = data.items.map((n) => (n.id === 'root' ? { ...n, name: groups.explorer } : n))
  const nodes = new Map(items.map((n) => [n.id, n]))
  const trash = folderId === 'trash'
  const current = trash ? null : nodes.get(folderId || 'root')
  if (folderId && !trash && (!current?.folder || current.deleted))
    return <Navigate to="/explorer" replace />
  const scope = current?.id

  function path(item) {
    const parts = []
    while (item) {
      parts.unshift(item)
      item = nodes.get(item.parent_id)
    }
    return parts
  }
  function open(id) {
    navigate('/explorer' + (id === 'root' ? '' : '/' + id))
  }
  const crumbs = path(current)
  const active = items.filter((n) =>
    trash
      ? n.deleted
      : !n.deleted &&
        n.id !== 'root' &&
        (scope === 'root' || !folderId
          ? n.parent_id === 'root' || !n.parent_id
          : n.parent_id === scope),
  )
  const visible = active
    .filter((n) => n.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.folder) - Number(a.folder) ||
        (sort === 'date'
          ? b.updated_at.localeCompare(a.updated_at)
          : sort === 'size'
            ? b.size - a.size
            : 0) ||
        a.name.localeCompare(b.name, language, { numeric: true }),
    )
  const chosen = visible.filter((n) => selected.includes(n.id))
  function toggle(n) {
    select(selected.includes(n.id) ? selected.filter((v) => v !== n.id) : [...selected, n.id])
  }
  function close() {
    if (!busy) {
      show(null)
      clear()
    }
  }
  async function done() {
    show(null)
    select([])
    await refresh()
  }
  function submit(values) {
    run(async () => {
      const { op, rows } = modal
      if (op === 'create_folder') await api('explorer/' + scope + '/folders', 'POST', values)
      else if (op === 'manage_permissions')
        await api('explorer/' + rows[0].id + '/access', 'PUT', values)
      else
        await api('explorer/actions', 'POST', { ids: rows.map((n) => n.id), action: op, ...values })
      await done()
    })
  }
  function upload(target, files) {
    if (!files.length) return
    run(async () => {
      if (!allows(target, target.folder ? 'upload' : 'overwrite'))
        throw Error(t('Keine Berechtigung.', 'Access denied.'))
      if (
        !target.folder &&
        !(await ask(target.name + ' → ' + files[0].name, {
          title: actions.overwrite,
          ok: actions.overwrite,
        }))
      )
        return
      try {
        for (const file of files) {
          if (file.size > data.max_mb * 1024 ** 2)
            throw Error(file.name + ' · ' + t('Maximal ', 'Maximum ') + data.max_mb + ' MB')
          report({ file: file.name, value: 0 })
          await sendFile(target.id, file, (value) => report({ file: file.name, value }))
        }
      } finally {
        report(null)
        await refresh()
      }
    })
  }
  function access(node) {
    run(async () => show({ op: 'manage_permissions', rows: [node], ...(await fetchAccess(node)) }))
  }
  function menu(rows) {
    clear()
    show({ op: 'menu', rows })
  }
  function drop(target) {
    if (!target || target.deleted || !target.folder) return {}
    return {
      'data-over': hover === target.id,
      onDragOver: (e) => {
        e.preventDefault()
        e.stopPropagation()
        highlight(target.id)
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) highlight('')
      },
      onDrop: (e) => {
        e.stopPropagation()
        e.preventDefault()
        highlight('')
        if (e.dataTransfer.files.length) {
          upload(target, Array.from(e.dataTransfer.files))
          return
        }
        const ids = e.dataTransfer.getData('application/x-explorer').split(',')
        const rows = items.filter((n) => ids.includes(n.id))
        if (!rows.length || rows.some((n) => n.parent_id === target.id)) return
        run(async () => {
          await api('explorer/actions', 'POST', { ids, action: 'move', destination: target.id })
          await done()
        })
      },
    }
  }
  const manage = (n) =>
    allows(n, 'manage_permissions') && can(user, 'roles.read') && can(user, 'users.read')
  const canPreview = (n) => /^(image\/|video\/|text\/|application\/pdf)/.test(n.mime_type)
  function openItem(n) {
    if (!trash && n.folder) return open(n.id)
    if (!trash && allows(n, 'download') && canPreview(n)) show({ op: 'preview', rows: [n] })
    else menu([n])
  }
  const row = modal?.rows[0]
  const op = modal?.op
  const targets = items
    .filter(
      (n) =>
        (op === 'move' || op === 'copy') &&
        n.folder &&
        !n.deleted &&
        (op === 'copy'
          ? allows(n, 'upload')
          : allows(n, 'move') &&
            modal?.rows.every(
              (r) =>
                r.parent_id !== n.id &&
                allows(n, r.folder ? 'create_folder' : 'upload') &&
                !path(n).includes(r),
            )),
    )
    .map((n) => [
      n.id,
      path(n)
        .map((p) => p.name)
        .join(' / '),
    ])
  function available(rows) {
    return (
      trash
        ? ['restore', 'purge']
        : ['rename', 'move', 'copy', 'overwrite', 'manage_permissions', 'delete']
    ).filter((a) => {
      if (rows.length > 1 && ['copy', 'rename', 'manage_permissions', 'overwrite'].includes(a))
        return false
      if (a === 'manage_permissions') return rows[0].folder && manage(rows[0])
      if (a === 'copy') return !rows[0].folder && allows(rows[0], 'download') && allows(rows[0], a)
      if (a === 'overwrite') return !rows[0].folder && allows(rows[0], a)
      return rows.every((n) => allows(n, a) && allows(nodes.get(n.parent_id), a))
    })
  }
  const title =
    op === 'menu' || op === 'preview'
      ? modal.rows.length === 1
        ? row.name
        : modal.rows.length + ' ' + t('ausgewählt', 'selected')
      : actions[op]
  const trashLabel = t('Papierkorb', 'Trash')
  return (
    <div className="drive">
      <header>
        <h1>{groups.explorer}</h1>
        <div className="row">
          <Button
            variant="ghost"
            size="icon"
            title={t('Aktualisieren', 'Refresh')}
            onClick={() => run(() => refresh())}
          >
            <RefreshCw />
          </Button>
          {allows(current, 'create_folder') && (
            <Button
              variant="outline"
              onClick={() => show({ op: 'create_folder', rows: [current] })}
            >
              <FolderPlus />
              {t('Neuer Ordner', 'New folder')}
            </Button>
          )}
          {allows(current, 'upload') && (
            <Button
              onClick={() => {
                replace.current = null
                askFile.current.multiple = true
                askFile.current.click()
              }}
              disabled={busy}
            >
              <Upload />
              {actions.upload}
            </Button>
          )}
        </div>
      </header>
      <input
        hidden
        ref={askFile}
        type="file"
        accept={data.extensions.map((x) => '.' + x).join(',')}
        onChange={(e) => {
          const files = Array.from(e.target.files)
          e.target.value = ''
          upload(replace.current || current, files)
        }}
      />
      <div className="drive-layout">
        <div className="drive-sidebar">
          <Folders
            key={JSON.stringify(
              items.filter((n) => n.folder && !n.deleted).map((n) => [n.id, n.parent_id, n.name]),
            )}
            items={items}
            current={scope}
            open={open}
            drop={drop}
            expanded={crumbs.map((n) => n.id)}
          />
          <button
            className="drive-bin"
            aria-current={trash ? 'page' : undefined}
            onClick={() => open('trash')}
          >
            <Trash2 />
            {trashLabel}
          </button>
        </div>
        <section className="drive-content" {...drop(current)}>
          <div className="drive-path">
            {trash ? (
              <strong>{trashLabel}</strong>
            ) : crumbs.length ? (
              crumbs.map((n, i) => (
                <div className="row" key={n.id}>
                  {i > 0 && <ChevronRight />}
                  <button onClick={() => open(n.id)}>{n.name}</button>
                </div>
              ))
            ) : (
              <strong>{t('Freigaben', 'Shared folders')}</strong>
            )}
            {manage(current) && (
              <Button
                variant="ghost"
                size="icon"
                title={actions.manage_permissions}
                onClick={() => access(current)}
              >
                <ShieldCheck />
              </Button>
            )}
          </div>
          <div className="drive-tools">
            <SearchBox
              label={t('In diesem Ordner suchen', 'Search this folder')}
              value={query}
              onChange={(v) => {
                search(v)
                select([])
              }}
            />
            <Select
              label={t('Sortierung', 'Sort by')}
              required
              value={sort}
              onChange={order}
              options={[
                ['name', 'Name'],
                ['date', t('Geändert', 'Modified')],
                ['size', t('Größe', 'Size')],
              ]}
            />
            <Button
              variant="outline"
              size="icon"
              title={grid ? t('Liste', 'List') : t('Kacheln', 'Grid')}
              onClick={() => {
                localStorage.explorerView = grid ? 'list' : 'grid'
                view(!grid)
              }}
            >
              {grid ? <List /> : <LayoutGrid />}
            </Button>
          </div>
          {progress && (
            <div className="row">
              <small>{progress.file}</small>
              <progress max="100" value={progress.value} />
              {progress.value}%
            </div>
          )}
          {!modal && <ErrorText error={error} />}
          {chosen.length > 0 && (
            <div className="row my-3">
              <Button size="sm" onClick={() => menu(chosen)}>
                {t('Aktionen', 'Actions')} ({chosen.length})
              </Button>
              <Button variant="ghost" size="sm" onClick={() => select([])}>
                {t('Auswahl aufheben', 'Clear selection')}
              </Button>
            </div>
          )}
          {!grid && !!visible.length && (
            <div className="drive-row drive-labels">
              <input
                type="checkbox"
                aria-label={t('Alle auswählen', 'Select all')}
                checked={chosen.length === visible.length}
                onChange={(e) => select(e.target.checked ? visible.map((n) => n.id) : [])}
              />
              <span>Name</span>
              <span>{t('Größe', 'Size')}</span>
              <span>{t('Geändert', 'Modified')}</span>
            </div>
          )}
          <div className={grid ? 'drive-grid' : ''}>
            {visible.map((n) => (
              <div
                key={n.id}
                className="drive-row"
                data-selected={selected.includes(n.id)}
                draggable={!trash && allows(n, 'move')}
                onDragStart={(e) =>
                  e.dataTransfer.setData(
                    'application/x-explorer',
                    (selected.includes(n.id) ? chosen : [n]).map((x) => x.id).join(','),
                  )
                }
                onContextMenu={(e) => {
                  e.preventDefault()
                  menu(selected.includes(n.id) ? chosen : [n])
                }}
                {...drop(n)}
              >
                <input
                  type="checkbox"
                  aria-label={n.name}
                  checked={selected.includes(n.id)}
                  onChange={() => toggle(n)}
                />
                <button className="drive-item" onClick={() => openItem(n)} title={n.name}>
                  <FileIcon item={n} />
                  <span className="truncate">{n.name}</span>
                </button>
                <small>{size(n.size)}</small>
                <small>{date(n.updated_at)}</small>
                <Button
                  variant="ghost"
                  size="icon"
                  title={t('Aktionen', 'Actions') + ' · ' + n.name}
                  onClick={() => menu([n])}
                >
                  <Ellipsis />
                </Button>
              </div>
            ))}
          </div>
          {!visible.length && (
            <div className="drive-empty">
              <FolderOpen />
              {query
                ? t('Keine Treffer', 'No matches')
                : trash
                  ? t('Der Papierkorb ist leer', 'Trash is empty')
                  : current
                    ? t('Dieser Ordner ist leer', 'This folder is empty')
                    : t('Keine Freigaben vorhanden', 'No folders shared')}
            </div>
          )}
          {allows(current, 'upload') && (
            <small className="drive-hint">
              <CloudUpload />
              {t('Dateien hier ablegen', 'Drop files here')} · {data.max_mb} MB
            </small>
          )}
        </section>
      </div>
      <AnimatePresence>
        {modal && (
          <Dialog title={title} close={close}>
            {op === 'preview' ? (
              <Preview item={row} />
            ) : op === 'manage_permissions' ? (
              <Access {...modal} item={row} save={submit} busy={busy} />
            ) : op === 'menu' ? (
              <div className="drive-menu">
                {!trash && modal.rows.length === 1 && !row.folder && allows(row, 'download') && (
                  <>
                    {canPreview(row) && (
                      <button onClick={() => show({ ...modal, op: 'preview' })}>
                        {t('Vorschau', 'Preview')}
                      </button>
                    )}
                    <a href={contentUrl(row)}>
                      <Download />
                      {t('Herunterladen', 'Download')}
                    </a>
                  </>
                )}
                {available(modal.rows).map((a) => (
                  <button
                    key={a}
                    onClick={() => {
                      if (a === 'manage_permissions') access(row)
                      else if (a === 'overwrite') {
                        replace.current = row
                        askFile.current.multiple = false
                        askFile.current.click()
                        show(null)
                      } else show({ ...modal, op: a })
                    }}
                  >
                    {actions[a]}
                  </button>
                ))}
                {!available(modal.rows).length &&
                  (trash || row.folder || !allows(row, 'download') || modal.rows.length > 1) && (
                    <small>{t('Keine Aktionen verfügbar', 'No actions available')}</small>
                  )}
              </div>
            ) : (
              <Operation op={op} items={modal.rows} targets={targets} save={submit} busy={busy} />
            )}
            <ErrorText error={error} />
          </Dialog>
        )}
      </AnimatePresence>
    </div>
  )
}
