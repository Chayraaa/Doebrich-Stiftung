import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { NodeViewWrapper } from '@tiptap/react'
import { ArrowLeft, ArrowRight, X, Images } from 'lucide-react'
import { t } from './core'
import { MediaPicker } from './MediaPicker'

const label = () => t('Bildergalerie', 'Image gallery')
const preview = (image) => '/api/media/' + image.attrs.mediaId + '/preview'

export function GalleryDialog({ user, initial = [], close, save }) {
  const [images, setImages] = useState(initial)
  function pick(first, items = [first]) {
    setImages((prev) => [
      ...prev,
      ...items
        .filter((m) => !prev.some((n) => n.attrs.mediaId === m.id))
        .map((m) => ({
          type: 'image',
          attrs: {
            mediaId: m.id,
            name: m.original_filename,
            mimeType: m.mime_type,
            alt: m.alt_text || '',
            display: 'embed',
          },
        })),
    ])
  }
  function move(from, to) {
    if (from === to || from < 0 || from >= images.length) return
    const next = [...images]
    next.splice(to, 0, ...next.splice(from, 1))
    setImages(next)
  }
  return (
    <MediaPicker
      user={user}
      images
      multiple
      title={label()}
      close={close}
      pick={pick}
      selected={images.map((n) => n.attrs.mediaId)}
    >
      <div className="row">
        <strong>
          {images.length} {t('Bilder', 'images')}
        </strong>
        {images.length < 2 && (
          <small>{t('Mindestens zwei Bilder auswählen', 'Choose at least two images')}</small>
        )}
        <button
          type="button"
          className="primary"
          disabled={images.length < 2}
          onClick={() => {
            save({ type: 'gallery', content: images })
            close()
          }}
        >
          {t('Übernehmen', 'Apply')}
        </button>
      </div>
      {!!images.length && (
        <div className="album-selection">
          {images.map((image, i) => (
            <div
              key={i}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-gallery-index', String(i))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const index = e.dataTransfer.getData('application/x-gallery-index')
                if (index !== '') {
                  e.preventDefault()
                  move(Number(index), i)
                }
              }}
            >
              <img
                draggable={false}
                loading="lazy"
                src={preview(image)}
                alt={image.attrs.alt || ''}
              />
              <input
                aria-label={t('Alternativtext', 'Alternative text') + ' ' + (i + 1)}
                placeholder={t('Alternativtext', 'Alternative text')}
                value={image.attrs.alt || ''}
                onChange={(e) =>
                  setImages(
                    images.map((n, j) =>
                      j === i ? { ...n, attrs: { ...n.attrs, alt: e.target.value } } : n,
                    ),
                  )
                }
              />
              <div className="row">
                {i + 1}
                <button
                  type="button"
                  title={t('Nach vorne', 'Move earlier')}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowLeft />
                </button>
                <button
                  type="button"
                  title={t('Nach hinten', 'Move later')}
                  disabled={i === images.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowRight />
                </button>
                <button
                  type="button"
                  title={t('Entfernen', 'Remove')}
                  onClick={() => setImages(images.filter((_, j) => i !== j))}
                >
                  <X />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </MediaPicker>
  )
}

export default function GalleryBlock({ editor, node, extension, getPos }) {
  const [open, setOpen] = useState(false)
  const images = node.toJSON().content
  function replace(content) {
    const from = getPos()
    if (typeof from === 'number')
      editor
        .chain()
        .focus()
        .insertContentAt({ from, to: from + node.nodeSize }, content)
        .run()
  }
  return (
    <NodeViewWrapper className="album-block" contentEditable={false}>
      <div className="row">
        <strong data-drag-handle="">
          <Images /> {label()} ({images.length})
        </strong>
        {editor.isEditable && (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              {t('Galerie bearbeiten', 'Edit gallery')}
            </button>
            <button type="button" onClick={() => replace(images)}>
              {t('In Einzelbilder umwandeln', 'Split into images')}
            </button>
          </>
        )}
      </div>
      <div className="album-grid">
        {images.map((image, i) => (
          <img key={i} loading="lazy" src={preview(image)} alt={image.attrs.alt || ''} />
        ))}
      </div>
      <AnimatePresence>
        {open && (
          <GalleryDialog
            user={extension.options.user}
            initial={images}
            close={() => setOpen(false)}
            save={replace}
          />
        )}
      </AnimatePresence>
    </NodeViewWrapper>
  )
}
