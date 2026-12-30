import { lazy, Suspense, useState } from 'react'
import { Download, ShieldCheck, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchSelect } from '@/components/ui/search-select'
import { contentUrl } from './explorerApi'
import { actions, t } from './core'
import { Field, Submit } from './ui'

const PdfReader = lazy(() => import('./PdfReader'))
export function Preview({ item }) {
  const url = contentUrl(item) + '?preview=true'
  const mime = item.mime_type
  return (
    <>
      <div className="media-preview">
        {mime === 'application/pdf' ? (
          <Suspense fallback={null}>
            <PdfReader src={url} height="62dvh" />
          </Suspense>
        ) : mime.startsWith('image/') ? (
          <img src={url} alt={item.name} />
        ) : mime === 'video/mp4' ? (
          <video className="w-full max-h-[62dvh]" controls playsInline src={url} />
        ) : (
          <iframe
            className="w-full h-[56dvh] rounded-lg bg-white"
            sandbox=""
            src={url}
            title={item.name}
          />
        )}
      </div>
      <Button asChild>
        <a href={contentUrl(item)}>
          <Download />
          {t('Herunterladen', 'Download')}
        </a>
      </Button>
    </>
  )
}

function Picker({ label, ...props }) {
  const [container, setContainer] = useState(null)
  return (
    <div ref={setContainer}>
      <SearchSelect
        label={label}
        placeholder={label}
        container={container}
        searchLabel={t('Suchen', 'Search')}
        empty={t('Keine Treffer', 'No matches')}
        {...props}
      />
    </div>
  )
}

const key = (r) => (r.role_id ? 'r' + r.role_id : 'u' + r.user_id)

export function Access({ item, acl, principals, save, busy }) {
  const [rules, setRules] = useState(acl.rules)
  const [inherit, setInherit] = useState(acl.inherit)
  const [expanded, expand] = useState(null)
  const options = principals.filter(([id]) => !rules.some((r) => key(r) === id))
  function add(id) {
    const field = id[0] === 'r' ? 'role_id' : 'user_id'
    setRules([...rules, { [field]: Number(id.slice(1)), permissions: ['read'] }])
    expand(id)
  }
  return (
    <form
      className="drive-access"
      onSubmit={(e) => {
        e.preventDefault()
        save({ inherit, revision: acl.revision, rules })
      }}
    >
      <p>
        {t(
          'Freigaben gelten nur zusammen mit den globalen Rollenrechten.',
          'Shares also require matching global role permissions.',
        )}
      </p>
      {item.id !== 'root' && (
        <label className="check">
          <input
            type="checkbox"
            checked={inherit}
            disabled={!acl.full}
            onChange={(e) => setInherit(e.target.checked)}
          />
          {t('Freigaben des übergeordneten Ordners übernehmen', 'Inherit parent permissions')}
        </label>
      )}
      <strong>{t('Direkte Freigaben', 'Direct access')}</strong>
      <Picker
        label={t('Rolle oder Person hinzufügen', 'Add role or person')}
        options={options}
        value=""
        onChange={add}
      />
      {rules.map((r) => {
        const id = key(r),
          rights = r.permissions
        const update = (permissions) =>
          setRules(rules.map((row) => (r === row ? { ...row, permissions } : row)))
        const fixed = rights.filter((p) => !acl.grantable.includes(p))
        const all = acl.grantable.every((p) => rights.includes(p))
        return (
          <section className="rounded-xl border p-3" key={id}>
            <div className="flex items-center gap-2">
              <button
                className="flex flex-1 items-center gap-2 text-left"
                type="button"
                aria-expanded={expanded === id}
                onClick={() => expand(expanded === id ? null : id)}
              >
                <ShieldCheck />
                {principals.find(([k]) => k === id)?.[1] || t('Unbekannt', 'Unknown')} (
                {rights.length})
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title={t('Freigabe entfernen', 'Remove access')}
                disabled={!!fixed.length}
                onClick={() => setRules(rules.filter((row) => row !== r))}
              >
                <Trash2 />
              </Button>
            </div>
            {expanded === id && (
              <>
                <Button
                  type="button"
                  className="my-2"
                  variant="secondary"
                  size="sm"
                  onClick={() => update([...fixed, ...(all ? ['read'] : acl.grantable)])}
                >
                  {all ? t('Nur lesen', 'Read only') : t('Alle auswählen', 'Select all')}
                </Button>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Array.from(new Set([...acl.grantable, ...fixed])).map((p) => (
                    <label className="check" key={p}>
                      <input
                        type="checkbox"
                        checked={rights.includes(p)}
                        disabled={p === 'read' || fixed.includes(p)}
                        onChange={(e) =>
                          update(e.target.checked ? [...rights, p] : rights.filter((a) => a !== p))
                        }
                      />
                      {actions[p]}
                    </label>
                  ))}
                </div>
              </>
            )}
          </section>
        )
      })}
      <Submit busy={busy} />
    </form>
  )
}

export function Operation({ op, items, targets, save, busy }) {
  const [destination, setDestination] = useState('')
  const input = ['create_folder', 'rename', 'copy'].includes(op)
  const target = ['move', 'copy'].includes(op)
  const destructive = ['purge', 'delete'].includes(op)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const values = Object.fromEntries(new FormData(e.currentTarget))
        save({ ...values, ...(target ? { destination } : {}) })
      }}
    >
      {op !== 'create_folder' && <p className="break-all">{items.map((i) => i.name).join(', ')}</p>}
      {op === 'purge' && (
        <p>
          {t(
            'Alle enthaltenen Dateien und Versionen werden unwiderruflich gelöscht.',
            'All contained files and versions will be permanently deleted.',
          )}
        </p>
      )}
      {op === 'delete' && <p>{t('In den Papierkorb verschieben?', 'Move to trash?')}</p>}
      {input && (
        <Field
          name="name"
          label={t('Name', 'Name')}
          autoFocus
          maxLength={255}
          defaultValue={op === 'create_folder' ? '' : items[0].name}
        />
      )}
      {target && (
        <Picker
          required
          label={t('Zielordner', 'Destination')}
          options={targets}
          value={destination}
          onChange={setDestination}
        />
      )}
      <Button
        size="lg"
        variant={destructive ? 'destructive' : 'default'}
        disabled={busy || (target && !destination)}
      >
        {actions[op]}
      </Button>
    </form>
  )
}
