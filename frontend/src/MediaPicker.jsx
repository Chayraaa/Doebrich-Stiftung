import { startTransition, useState } from 'react'
import { Paperclip, Upload } from 'lucide-react'
import { can, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load } from './ui'
import { useFileDrop, uploadBatch, uploadCover } from './mediaUpload'
import './editor.css'

export function MediaPicker({
  user,
  close,
  pick,
  images = false,
  pdf = false,
  multiple = false,
  selected = [],
  title,
  children,
}) {
  const [offset, set] = useState(0),
    { busy, run, error } = useTask()
  const [query, search] = useState('')
  const source = useData(
    'media?limit=18&offset=' +
      offset +
      (pdf ? '&pdf=true' + (query.trim() ? '&q=' + encodeURIComponent(query.trim()) : '') : ''),
    pdf ? 200 : 0,
  )
  const receive = async (files) => {
    if (pdf && (files.length !== 1 || !files[0].name.toLowerCase().endsWith('.pdf')))
      throw Error(t('Bitte ein PDF auswählen.', 'Choose one PDF.'))
    const uploaded =
      images && !multiple ? [await uploadCover(files)] : await uploadBatch(files, images)
    if (pdf && uploaded[0].mime_type !== 'application/pdf')
      throw Error(t('PDF erforderlich', 'PDF required'))
    await pick(uploaded[0], uploaded)
  }
  const drop = useFileDrop(can(user, 'media.create') && !busy, receive)
  const items = source.data?.items.filter((m) =>
    pdf ? m.mime_type === 'application/pdf' : !images || m.mime_type.startsWith('image/'),
  )
  return (
    <Dialog
      className={multiple ? 'album-dialog' : undefined}
      title={title || t('Medien auswählen', 'Choose media')}
      close={close}
    >
      <div className="media-drop" {...drop.props}>
        {can(user, 'media.create') && (
          <label className="upload">
            <Upload />
            {t('Hochladen oder hier ablegen', 'Upload or drop here')}
            <input
              disabled={busy || drop.busy}
              multiple={multiple || (!images && !pdf)}
              type="file"
              accept={pdf ? '.pdf' : '.png,.jpg,.jpeg,.webp' + (images ? '' : ',.pdf,.mp4')}
              onChange={(e) => {
                const files = Array.from(e.target.files)
                e.target.value = ''
                if (files.length) run(() => receive(files))
              }}
            />
          </label>
        )}
        <ErrorText error={error || drop.error} />
        {(busy || drop.busy) && <small>{t('Wird hochgeladen …', 'Uploading…')}</small>}
        {pdf && (
          <input
            type="search"
            maxLength={150}
            placeholder={t('PDF suchen', 'Search PDFs')}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              set(0)
            }}
          />
        )}
        {children && <fieldset disabled={busy || drop.busy}>{children}</fieldset>}
        <Load source={source}>
          <div className="gallery">
            {items?.map((m) => (
              <button
                type="button"
                disabled={busy || drop.busy || selected.includes(m.id)}
                key={m.id}
                onClick={() => run(() => pick(m))}
              >
                {m.mime_type.startsWith('image/') ? (
                  <img src={m.urls.preview} alt={m.alt_text || ''} />
                ) : (
                  <Paperclip />
                )}
                <small>{m.original_filename}</small>
              </button>
            ))}
          </div>
          {!items?.length && (
            <p>
              {t('Keine passenden Dateien auf dieser Seite.', 'No matching files on this page.')}
            </p>
          )}
          <div className="row">
            <button
              type="button"
              disabled={!offset}
              onClick={() => startTransition(() => set(offset - 18))}
            >
              {t('Zurück', 'Previous')}
            </button>
            <button
              type="button"
              disabled={source.data?.items.length !== 18}
              onClick={() => startTransition(() => set(offset + 18))}
            >
              {t('Weiter', 'Next')}
            </button>
          </div>
        </Load>
      </div>
    </Dialog>
  )
}
