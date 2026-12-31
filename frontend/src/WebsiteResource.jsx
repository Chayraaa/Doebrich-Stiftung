import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence } from 'motion/react'
import { Paperclip, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchSelect } from '@/components/ui/search-select'
import { api, can, t } from './core'
import { MediaPicker } from './MediaPicker'
import { usePages } from './pageOptions'
export function WebsiteResource({
  user,
  label,
  value,
  onChange,
  documentOnly = false,
  removable = false,
}) {
  const [picker, show] = useState(false)
  const read = can(user, 'media.read')
  const media = value?.startsWith('/media/')
  const file = useQuery({
    queryKey: ['linked-pdf', value],
    enabled: !!media && read,
    queryFn: () => api(value.slice(1)),
  })
  const pages = usePages(!documentOnly)
  const options = pages.data || []
  const filename =
    file.data?.original_filename ||
    (media ? 'PDF #' + value.slice(7) : t('Infoblatt aus dem Archiv', 'Archived information sheet'))

  return (
    <div className="resource-field sm:col-span-2 grid gap-2 min-w-0">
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
          <div className="min-w-0 max-w-full flex-auto">
            <SearchSelect
              showPath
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
        {(documentOnly || removable) && value && (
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
