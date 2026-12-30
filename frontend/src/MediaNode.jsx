import { lazy, Suspense, useContext, useRef, useState } from 'react'
import { NodeViewWrapper } from '@tiptap/react'
import { AnimatePresence } from 'motion/react'
import { ArrowDownRight, Download, Eye, GripVertical, PanelTop, Trash2 } from 'lucide-react'
import { LocaleContext, t } from './core'
import { Dialog } from './ui'

const PdfReader = lazy(() => import('./PdfReader'))
const clamp = (value, min, max) => Math.round(Math.min(max, Math.max(min, value)))

function Content({ attrs, image, height }) {
  const src = '/api/media/' + Number(attrs.mediaId) + '/preview'
  if (attrs.mimeType === 'video/mp4')
    return (
      <video controls playsInline preload="none" src={src} aria-label={attrs.name}
        style={{ width: '100%', maxHeight: '70dvh' }} />
    )
  return image ? (
    <img loading="lazy" src={src} alt={attrs.alt || ''} draggable={false} />
  ) : (
    <Suspense fallback={<small>{t('PDF wird geladen …', 'Loading PDF…')}</small>}>
      <PdfReader key={src} src={src} height={height} />
    </Suspense>
  )
}

function Resize({ image, width, height, update }) {
  const start = useRef(null)
  const [size, set] = useState(null)
  const label = t('Größe ändern', 'Resize')
  function finish(e) {
    const state = start.current
    if (!state) return
    start.current = null
    state.el.style.width = width + '%'
    if (state.reader) state.reader.style.height = height + 'px'
    if (e.type === 'pointerup' && size) update(size)
    set(null)
  }
  return (
    <button
      type="button"
      className="resize-media"
      aria-label={label}
      title={label}
      draggable={false}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
          update({ widthPercent: clamp(width + (e.key === 'ArrowLeft' ? -5 : 5), 20, 100) })
        else if (!image)
          update({ readerHeight: clamp(height + (e.key === 'ArrowUp' ? -30 : 30), 200, 1200) })
      }}
      onPointerDown={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const el = e.currentTarget.parentElement
        start.current = {
          el,
          x: e.clientX,
          y: e.clientY,
          reader: el.querySelector('.pdf-reader'),
          base: el.parentElement.clientWidth,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const state = start.current
        if (!state) return
        const next = { widthPercent: clamp(width + (100 * (e.clientX - state.x)) / state.base, 20, 100) }
        state.el.style.width = next.widthPercent + '%'
        if (!image) {
          next.readerHeight = clamp(height + e.clientY - state.y, 200, 1200)
          if (state.reader) state.reader.style.height = next.readerHeight + 'px'
        }
        set(next)
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      {size && (
        <span>
          {size.widthPercent}% {size.readerHeight && '× ' + size.readerHeight + ' px'}
        </span>
      )}
      <ArrowDownRight />
    </button>
  )
}

export default function MediaNode({ node, editor, updateAttributes, deleteNode }) {
  // Tiptap memoizes node views independently of the surrounding React page.
  useContext(LocaleContext)
  const [preview, show] = useState(false)
  const image = node.type.name === 'image'
  const attrs = node.attrs
  const name = attrs.name || attrs.alt || (image ? t('Bild', 'Image') : 'PDF')
  const display = attrs.display
  const width = attrs.widthPercent || 100,
    height = attrs.readerHeight || 500
  const modes = [
    ['preview', Eye, t('Vorschau', 'Preview')],
    ['download', Download, t('Zum Download', 'Download')],
    ['embed', PanelTop, t('Eingebettet', 'Embedded')],
  ]
  return (
    <NodeViewWrapper className="media-node" contentEditable={false}>
      <div className="media-controls">
        {editor.isEditable && (
          <span className="move-media" data-drag-handle="" title={t('Verschieben', 'Move')}>
            <GripVertical />
          </span>
        )}
        <button
          type="button"
          className="media-name"
          title={t('Vorschau öffnen', 'Open preview')}
          onClick={() => show(true)}
        >
          {display === 'download' ? <Download /> : <Eye />}
          <span>{name}</span>
        </button>
        {editor.isEditable && (
          <>
            {modes.map(([key, Icon, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={key === display}
                title={label}
                aria-label={label}
                onClick={() => updateAttributes({ display: key })}
              >
                <Icon />
                {key === display && <span className="media-mode">{label}</span>}
              </button>
            ))}
            <button
              type="button"
              title={t('Aus Inhalt entfernen', 'Remove from content')}
              onClick={() => deleteNode()}
            >
              <Trash2 />
            </button>
          </>
        )}
      </div>
      {display === 'embed' && (
        <div className="media-frame" style={{ width: width + '%' }}>
          <Content {...{ attrs, image, height }} />
          {editor.isEditable && (
            <Resize image={image || attrs.mimeType === 'video/mp4'} width={width} height={height} update={updateAttributes} />
          )}
        </div>
      )}
      <AnimatePresence>
        {preview && (
          <Dialog title={name} close={() => show(false)}>
            <div className="media-preview">
              <Content {...{ attrs, image }} height="62dvh" />
            </div>
            <a className="row" href={'/media/' + Number(attrs.mediaId) + '/download'}>
              <Download />
              {t('Datei herunterladen', 'Download file')}
            </a>
          </Dialog>
        )}
      </AnimatePresence>
    </NodeViewWrapper>
  )
}
