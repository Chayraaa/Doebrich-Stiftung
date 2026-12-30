import DirectoryFields, { DirectoryIcon, Period } from './DirectoryFields'
import LanguageOrder from './LanguageOrder'
import ReferenceName from './ReferenceName'
import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { api, can, form, groups, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load, Pager, SearchBox, Submit } from './ui'
import { useAsk } from './dialogs'

const size = 15
export default function Reference({ kind, user }) {
  const languages = kind === 'languages'
  const recipient = kind === 'scholarship_recipients'
  const directory = recipient || kind === 'churches'
  const endpoint = kind.replaceAll('_', '-')
  const countries = useData(directory && can(user, 'countries.read') ? 'countries' : null)
  const source = useData(languages ? 'languages?include_inactive=true' : endpoint)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const [record, select] = useState(null)
  const allow = (action) => can(user, kind + '.' + action)
  const items = (source.data?.items || [])
    .map((row) =>
      recipient ? { ...row, name: [row.first_name, row.last_name].filter(Boolean).join(' ') } : row,
    )
    .filter((row) => !recipient || status === 'all' || Boolean(row.is_former) === (status === 'former'))
    .filter((row) =>
      [row.name, row.iso_code, row.native_name, row.code, row.country_name, row.abbreviation].some(
        (value) => value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    )
  const current = Math.min(page, Math.max(0, Math.ceil(items.length / size) - 1))
  function renderRow(row) {
    const code = row.iso_code || row.code
    return (
      <button key={code ?? row.id} className="entry" onClick={() => select(row)}>
        <span className="flex items-center gap-4 text-left">
          {directory ? (
            <DirectoryIcon row={row} user={user} />
          ) : (
            <span className="rounded-lg border px-2 py-1 text-center text-sm font-medium min-w-12">
              {code}
            </span>
          )}
          <span>
            <strong>
              {row.name}
              {row.abbreviation && ' · ' + row.abbreviation}
            </strong>
            {directory && <small>{row.country_name}</small>}
            {languages && <small>{row.native_name}</small>}
          </span>
        </span>
        <span className="row">
          {languages && (
            <small>
              {t('Position', 'Position')} {row.sort_order}
            </small>
          )}
          {languages && (
            <span
              className="rounded-full bg-[var(--side)] px-3 py-1 text-sm"
              style={{
                color: row.is_default ? 'var(--accent)' : row.active ? 'var(--green)' : 'var(--muted)',
              }}
            >
              {row.is_default
                ? t('Standard', 'Default')
                : row.active
                  ? t('Aktiv', 'Active')
                  : t('Inaktiv', 'Inactive')}
            </span>
          )}
          {recipient && (
            <small>
              <Period row={row} />
            </small>
          )}
          <ChevronRight />
        </span>
      </button>
    )
  }
  const add = recipient
    ? t('Stipendiat hinzufügen', 'Add scholarship recipient')
    : directory
      ? t('Kirche hinzufügen', 'Add church')
      : languages
        ? t('Sprache hinzufügen', 'Add language')
        : t('Land hinzufügen', 'Add country')
  return (
    <>
      <header>
        <h1>{groups[kind]}</h1>
        {allow('create') && (
          <Button size="lg" onClick={() => select({})}>
            <Plus />
            {add}
          </Button>
        )}
      </header>
      {recipient && (
        <div className="tabs">
          {[
            ['all', t('Alle', 'All')],
            ['current', t('Aktuell', 'Current')],
            ['former', t('Ehemalige', 'Former')],
          ].map(([k, label]) => (
            <button
              type="button"
              key={k}
              aria-pressed={status === k}
              className={status === k ? 'active' : ''}
              onClick={() => {
                setStatus(k)
                setPage(0)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <SearchBox
        value={search}
        label={
          directory
            ? t('Name oder Land suchen', 'Search by name or country')
            : t('Name oder Code suchen', 'Search by name or code')
        }
        onChange={(v) => {
          setSearch(v)
          setPage(0)
        }}
      />
      <Load source={source}>
        {!items.length && (
          <p className="empty">
            {search ? t('Keine Treffer', 'No matches') : t('Noch keine Einträge', 'No entries yet')}
          </p>
        )}
        {languages && allow('update') && !search.trim() && items.length > 1 ? (
          <LanguageOrder items={items} render={renderRow} refresh={source.refresh} />
        ) : (
          <>
            {languages && allow('update') && search.trim() && (
              <small>{t('Zum Sortieren die Suche leeren.', 'Clear the search to reorder.')}</small>
            )}
            {languages
              ? items.map(renderRow)
              : items.slice(current * size, (current + 1) * size).map(renderRow)}
            {!languages && <Pager page={current} setPage={setPage} total={items.length} size={size} />}
          </>
        )}
      </Load>
      <AnimatePresence>
        {record && (
          <RecordDialog
            {...{ record, endpoint, languages, allow, add, recipient, directory, user, countries }}
            close={() => select(null)}
            refresh={source.refresh}
          />
        )}
      </AnimatePresence>
    </>
  )
}

function RecordDialog({
  record,
  endpoint,
  languages,
  allow,
  add,
  close,
  refresh,
  recipient,
  directory,
  user,
  countries,
}) {
  const key = record.id ?? record.code
  const existing = key !== undefined
  const path = existing ? endpoint + '/' + encodeURIComponent(key) : endpoint
  const editable = allow(existing ? 'update' : 'create')
  const [disabled, setDisabled] = useState(false)
  const [active, setActive] = useState(record.active ?? true)
  const [primary, setPrimary] = useState(record.is_default ?? false)
  const { busy, run, error } = useTask()
  const ask = useAsk()
  async function save(method, data) {
    await api(path, method, data)
    await refresh()
    close()
  }
  function submit(e) {
    e.preventDefault()
    if (!editable || disabled) return
    const data = form(e)
    if (directory) {
      for (const field of ['country_id', 'logo_id', 'profile_picture_id']) {
        if (field in data) data[field] = data[field] ? Number(data[field]) : null
      }
      if (recipient) {
        data.last_name = data.last_name.trim() || null
        data.is_former = Boolean(data.is_former)
        for (const field of ['scholarship_start', 'scholarship_end']) {
          const year = field + '_year'
          if (year in data) {
            data[year] = data[year] ? Number(data[year]) : null
            data[field] = null
          } else {
            data[field] = data[field] || null
            data[year] = null
          }
        }
      } else data.abbreviation = data.abbreviation || null
    }
    if (languages) {
      data.active = active
      if (primary && !record.is_default) data.is_default = true
    }
    run(async () => {
      if (
        record.active &&
        !active &&
        !(await ask(
          t(
            'Veröffentlichte Inhalte dieser Sprache werden bis zur erneuten Aktivierung ausgeblendet. Übersetzungen bleiben erhalten.',
            'Published content in this language will be hidden until reactivation. Translations are preserved.',
          ),
          { title: t('Sprache deaktivieren?', 'Deactivate language?') },
        ))
      )
        return
      await save(existing ? 'PATCH' : 'POST', data)
    })
  }
  return (
    <Dialog
      title={existing ? record.name : add}
      close={() => {
        if (!busy) close()
      }}
    >
      <form onSubmit={submit}>
        {directory ? (
          <DirectoryFields {...{ record, recipient, user, countries, editable, setDisabled }} />
        ) : (
          <ReferenceName {...{ record, languages, editable }} />
        )}
        {languages && (
          <>
            <label className="check">
              <Checkbox checked={active} disabled={!editable || primary} onCheckedChange={setActive} />
              {t('Aktiv', 'Active')}
            </label>
            <label className="check">
              <Checkbox
                checked={primary}
                disabled={!editable || !allow('update') || !active || record.is_default}
                onCheckedChange={setPrimary}
              />
              {t('Standardsprache', 'Default language')}
            </label>
            {record.is_default && (
              <small>
                {t(
                  'Zum Wechseln eine andere aktive Sprache als Standard festlegen.',
                  'To switch, set another active language as the default.',
                )}
              </small>
            )}
          </>
        )}
        <ErrorText error={error} />
        <div className="row">
          {editable && (
            <Submit busy={busy} disabled={disabled}>
              {t('Speichern', 'Save')}
            </Submit>
          )}
          {existing && !record.is_default && allow('delete') && (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (await ask(record.name + t(' wirklich löschen?', ' — delete this record?')))
                    await save('DELETE')
                })
              }
            >
              <Trash2 />
              {t('Löschen', 'Delete')}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
