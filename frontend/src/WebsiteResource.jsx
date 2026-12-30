import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence } from 'motion/react'
import { Paperclip, ExternalLink, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchSelect } from '@/components/ui/search-select'
import { api, can, t } from './core'
import { MediaPicker } from './MediaPicker'
import { releases, managedPage } from './website/catalog'

async function pageOptions({ signal }) {
  const response = await fetch('/stiftungsarchiv/index.json', { signal })
  if (!response.ok) throw Error()
  const index = await response.json()
  const pages = new Map(
    Object.entries(index)
      .filter(
        ([path]) => /^[\w/-]+$/.test(path) && !path.startsWith('intern') && !managedPage(path),
      )
      .map(([path, page]) => ['/de/' + path, page.title]),
  )
  for (const row of await releases(signal).catch(() => [])) {
    pages.set('/de/' + row.path, row.title)
  }
  return [...pages].sort((a, b) => a[1].localeCompare(b[1], 'de'))
}
export function WebsiteResource({ user, label, value, onChange, documentOnly = false }) {
  const [picker, show] = useState(false)
  const read = can(user, 'media.read')
  const media = value?.startsWith('/media/')
  const file = useQuery({
    queryKey: ['linked-pdf', value],
    enabled: !!media && read,
    queryFn: () => api(value.slice(1)),
  })
  const pages = useQuery({
    queryKey: ['website-pages'],
    enabled: !documentOnly,
    queryFn: pageOptions,
    staleTime: 60000,
  })
  const options = pages.data || []
  const filename =
    file.data?.original_filename ||
    (media ? 'PDF #' + value.slice(7) : t('Infoblatt aus dem Archiv', 'Archived information sheet'))

  return (
    <div className="sm:col-span-2 grid gap-2 min-w-0">
      <strong className="text-sm">{label}</strong>
      {value && (
        <a
          href={value}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 text-primary break-all"
        >
          {media || documentOnly ? filename : t('Seite öffnen', 'Open page')}
          <ExternalLink />
        </a>
      )}
      <div className="flex flex-wrap gap-2 items-center">
        {!documentOnly && (
          <div className="min-w-0 flex-auto">
            <SearchSelect
              label={label}
              options={options}
              value={value}
              onChange={onChange}
              placeholder={t('Seite auswählen', 'Choose page')}
              searchLabel={t('Seiten durchsuchen', 'Search pages')}
              empty={t('Keine Seiten gefunden', 'No pages found')}
            />
          </div>
        )}
        {read && (
          <Button variant="outline" type="button" onClick={() => show(true)}>
            <Paperclip />
            {t('PDF auswählen', 'Choose PDF')}
          </Button>
        )}
        {documentOnly && value && (
          <Button type="button" variant="outline" onClick={() => onChange('')}>
            {t('Entfernen', 'Remove')}
          </Button>
        )}
      </div>
      <AnimatePresence>
        {picker && (
          <MediaPicker
            pdf
            user={user}
            close={() => show(false)}
            pick={(m) => {
              onChange('/media/' + m.id)
              show(false)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

export function Supplements({ user, entries, onChange }) {
  function update(i, changes) {
    onChange(entries.map((entry, j) => (i === j ? { ...entry, ...changes } : entry)))
  }
  return (
    <section className="sm:col-span-2 grid gap-4">
      <h3>{t('Zusatzmaterial je Ausgabe', 'Supplements by issue')}</h3>
      {entries.map(({ issue, path }, i) => (
        <div key={i} className="grid gap-3 rounded-xl border p-4">
          <div className="row">
            <label>
              {t('Ausgabe', 'Issue')}
              <input
                type="number"
                min="1"
                max="999999"
                required
                value={issue || ''}
                onChange={(e) => update(i, { issue: Number(e.target.value) })}
              />
            </label>
            <Button
              variant="outline"
              type="button"
              onClick={() => onChange(entries.filter((_, j) => i !== j))}
            >
              <Trash2 />
              {t('Entfernen', 'Remove')}
            </Button>
          </div>
          <WebsiteResource
            user={user}
            label={t('Zusatzmaterial', 'Supplement')}
            value={path}
            onChange={(path) => update(i, { path })}
          />
        </div>
      ))}
      <Button
        className="justify-self-start"
        variant="outline"
        type="button"
        onClick={() => onChange([...entries, { issue: 0, path: '' }])}
      >
        <Plus />
        {t('Ausgabe hinzufügen', 'Add issue')}
      </Button>
    </section>
  )
}
