import { useState } from 'react'
import { SearchSelect } from '@/components/ui/search-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog } from './ui'
import { usePages } from './pageOptions'
import { t } from './core'

export default function LinkDialog({ editor, close }) {
  const original = editor.getAttributes('link').href || ''
  const local = original === '/' || original.startsWith('/de/')
  const [internal, setInternal] = useState(!original || local)
  const [page, select] = useState(local ? original : '')
  const [url, setUrl] = useState(local ? '' : original)
  const [container, setContainer] = useState(null)
  const [text, setText] = useState('')
  const { data: rows = [], isLoading, isError } = usePages(internal)
  const pages = [['/', t('Startseite', 'Home')], ...rows]
  const insert = editor.state.selection.empty && !original
  const href = internal ? page : url.trim()
  const title = pages.find(([path]) => path === page)?.[1]
  const valid = internal ? !!page : /^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(href)
  function apply(remove = false) {
    if (editor.isDestroyed || (!remove && !valid)) return
    const c = editor.chain().focus().extendMarkRange('link')
    if (remove) c.unsetLink().run()
    else if (insert)
      c.insertContent({
        type: 'text',
        text: text.trim() || (internal && title) || href,
        marks: [{ type: 'link', attrs: { href } }],
      }).run()
    else c.setLink({ href }).run()
    close()
  }
  return (
    <Dialog title={t('Link bearbeiten', 'Edit link')} close={close}>
      <div className="resource-field grid gap-4" ref={setContainer}>
        <div className="tabs">
          <button type="button" aria-pressed={internal} onClick={() => setInternal(true)}>
            {t('Interne Seite', 'Internal page')}
          </button>
          <button type="button" aria-pressed={!internal} onClick={() => setInternal(false)}>
            {t('Externer Link', 'External link')}
          </button>
        </div>
        {internal ? (
          <>
            <SearchSelect
              showPath
              container={container}
              label={t('Zielseite', 'Destination page')}
              placeholder={
                isLoading
                  ? t('Seiten werden geladen …', 'Loading pages…')
                  : page || t('Seite auswählen', 'Choose page')
              }
              searchLabel={t('Seiten durchsuchen', 'Search pages')}
              empty={t('Keine Seiten gefunden', 'No pages found')}
              options={pages}
              value={page}
              onChange={select}
            />
            {isError && (
              <p role="alert">
                {t('Seiten konnten nicht geladen werden.', 'Unable to load pages.')}
              </p>
            )}
            {page && <small className="break-all">{page}</small>}
          </>
        ) : (
          <label>
            {t('Adresse', 'Address')}
            <Input
              type="text"
              placeholder="https://, mailto:, tel:"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
        )}
        {insert && (
          <label>
            {t('Linktext', 'Link text')}
            <Input
              value={text}
              placeholder={(internal && title) || href}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
        )}
        <div className="row">
          {original && (
            <Button type="button" variant="outline" onClick={() => apply(true)}>
              {t('Link entfernen', 'Remove link')}
            </Button>
          )}
          <Button type="button" onClick={() => apply()} disabled={!valid}>
            {t('Link übernehmen', 'Apply link')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
