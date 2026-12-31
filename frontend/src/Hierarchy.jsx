import { useNavigate, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { SearchSelect } from '@/components/ui/search-select'
import { Button } from '@/components/ui/button'
import { api, can, t, types, useData, useTask } from './core'

export default function Hierarchy({ pub, user, code, placement, place, canSubmit, editable }) {
  const source = useData('editor-options?scope=hierarchy')
  const client = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const { busy, run, error } = useTask()
  const items = source.data?.items || []
  const index = new Map(items.map((p) => [p.id, p]))
  const title = (p) => p.titles[code] || p.titles.de || Object.values(p.titles)[0] || '#' + p.id
  const options = (rows) =>
    rows
      .map((p) => [p.id, title(p) + ' · ' + types[p.type] + ' #' + p.id])
      .sort((a, b) => a[1].localeCompare(b[1]))
  const scope = pub.permission_type || pub.type
  const destination = index.get(placement.parent_id)
  const target =
    pub.type === 'page'
      ? destination?.permission_type || destination?.type || (placement.parent_id ? scope : 'page')
      : scope
  const permits = (type, action) => can(user, type + '.' + action)
  function canMove(type) {
    return (
      permits(type, 'read') &&
      (pub.id
        ? permits(type, 'update') && (scope === type || permits(type, 'create'))
        : permits(type, 'create'))
    )
  }
  const attach =
    permits('page', 'read') &&
    permits('page', 'update') &&
    permits(scope, 'update') &&
    (scope === 'page' || permits(scope, 'create'))
  const detach = permits(scope, 'update') && canMove('page')
  function allowed(p) {
    if (p.id !== placement.parent_id && !canMove(p.permission_type || p.type)) return false
    while (p) {
      if (p.id === pub.id) return false
      p = index.get(p.parent_id)
    }
    return true
  }
  const children = items.filter((p) => p.parent_id === pub.id)
  const action = t('Bestehende Seite zuordnen', 'Attach existing page')
  const standalone = t('Eigenständige Seite', 'Standalone page')
  const search = {
    searchLabel: t('Inhalte suchen', 'Search content'),
    empty: t('Keine Treffer', 'No matches'),
  }
  const state = { from: location.pathname, parentId: pub.id, permissionType: scope }
  function move(page, parent_id) {
    run(async () => {
      await api('publications/' + page.id, 'PATCH', {
        type: 'page',
        version: page.version,
        parent_id,
        details: { identifier: page.identifier },
      })
      client.removeQueries({
        type: 'inactive',
        queryKey: ['publications/' + page.id],
      })
      await source.refresh()
    })
  }
  if (!source.data?.items && pub.id) return null
  return (
    <>
      {pub.type === 'page' && (
        <fieldset className="grid gap-3 min-w-0" disabled={!editable}>
          <strong>{t('Übergeordneter Inhalt', 'Parent content')}</strong>
          <SearchSelect
            {...search}
            label={t('Übergeordneter Inhalt', 'Parent content')}
            placeholder={standalone}
            options={[
              ...(canMove('page') || !placement.parent_id ? [[0, standalone]] : []),
              ...options(items.filter(allowed)),
            ]}
            value={placement.parent_id || 0}
            onChange={(id) => place({ ...placement, parent_id: id || null })}
          />
          {placement.parent_id && (
            <label>
              {t('Reihenfolge', 'Sort order')}
              <input
                type="number"
                min="0"
                max="2147483647"
                value={placement.sort_order}
                onChange={(e) => place({ ...placement, sort_order: Number(e.target.value) })}
              />
            </label>
          )}
          {placement.parent_id && (
            <p className="text-sm">
              {t('Berechtigungen von', 'Permissions from')} {types[target]}
            </p>
          )}
        </fieldset>
      )}
      {!pub.id && permits(target, 'read') && permits(target, 'create') && (
        <fieldset className="page-children">
          <strong>{t('Unterseiten', 'Subpages')}</strong>
          {attach && (
            <p className="text-sm">
              {t(
                'Bestehende Seiten kannst du nach dem Speichern zuordnen.',
                'You can attach existing pages after saving.',
              )}
            </p>
          )}
          {editable && (
            <Button
              type="submit"
              name="newChild"
              variant="outline"
              className="h-auto whitespace-normal"
              disabled={!canSubmit}
            >
              {t('Entwurf speichern und Unterseite anlegen', 'Save draft and create subpage')}
            </Button>
          )}
        </fieldset>
      )}
      {pub.id && permits(scope, 'read') && (
        <fieldset disabled={busy || pub.status === 'archived'} className="page-children">
          <strong>
            {t('Unterseiten', 'Subpages')} ({children.length})
          </strong>
          {children.map((p) => (
            <div key={p.id}>
              <button
                type="button"
                className="tree-parent"
                onClick={() =>
                  navigate(
                    '/editor/' + p.id + '/' + (p.titles[code] ? code : Object.keys(p.titles)[0]),
                    { state },
                  )
                }
              >
                {title(p)}
              </button>
              {detach && p.status !== 'archived' && (
                <Button type="button" variant="outline" onClick={() => move(p, null)}>
                  {t('Lösen', 'Detach')}
                </Button>
              )}
            </div>
          ))}
          {attach && (
            <SearchSelect
              {...search}
              label={action}
              value={null}
              placeholder={action}
              options={options(
                items.filter(
                  (p) => p.type === 'page' && !p.parent_id && p.status !== 'archived' && allowed(p),
                ),
              )}
              onChange={(id) => move(index.get(id), pub.id)}
            />
          )}
          {permits(scope, 'create') && (
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/new/page/' + code, { state })}
            >
              + {t('Neue Unterseite', 'New subpage')}
            </Button>
          )}
          {(attach || detach) && (
            <small>
              {t(
                'Zuordnungen hier gelten sofort und ändern keine öffentlichen Links.',
                'Changes here apply immediately and leave public links intact.',
              )}
            </small>
          )}
          {error && <small role="alert">{error}</small>}
        </fieldset>
      )}
    </>
  )
}
