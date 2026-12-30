import { startTransition, useState } from 'react'
import { Paperclip, Upload } from 'lucide-react'
import { can, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load } from './ui'
import { useFileDrop, uploadBatch, uploadCover } from './mediaUpload'
import './editor.css'

export function MediaPicker({ user, close, pick, images = false }) {
  const [offset, set] = useState(0),
    { busy, run, error } = useTask()
  const source = useData('media?limit=18&offset=' + offset)
  const receive = async (files) => {
    const uploaded = images ? [await uploadCover(files)] : await uploadBatch(files)
    await pick(uploaded[0], uploaded)
  }
  const drop = useFileDrop(can(user, 'media.create') && !busy, receive)
  const items = source.data?.items.filter((m) => !images || m.mime_type.startsWith('image/'))
  return (
    <Dialog title={t('Medien auswählen', 'Choose media')} close={close}>
      <div className="media-drop" {...drop.props}>
        {can(user, 'media.create') && (
          <label className="upload">
            <Upload />
            {t('Hochladen oder hier ablegen', 'Upload or drop here')}
            <input
              disabled={busy || drop.busy}
              multiple={!images}
              type="file"
              accept={'.png,.jpg,.jpeg,.webp' + (images ? '' : ',.pdf,.mp4')}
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
        <Load source={source}>
          <div className="gallery">
            {items?.map((m) => (
              <button
                type="button"
                disabled={busy || drop.busy}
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
            <p>{t('Keine passenden Dateien auf dieser Seite.', 'No matching files on this page.')}</p>
          )}
          <div className="row">
            <button disabled={!offset} onClick={() => startTransition(() => set(offset - 18))}>
              {t('Zurück', 'Previous')}
            </button>
            <button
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
