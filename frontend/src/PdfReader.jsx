import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { t } from './core'

GlobalWorkerOptions.workerSrc = worker

export default function PdfReader({ src, height }) {
  const [pdf, setPdf] = useState(null)
  const [number, page] = useState(1)
  const [scale, zoom] = useState(1)
  const [failed, fail] = useState(false)
  const canvas = useRef(null)
  useEffect(() => {
    let current = true
    const task = getDocument({ url: src, disableRange: true, isEvalSupported: false })
    task.promise.then(
      (doc) => {
        if (current) setPdf(doc)
      },
      () => {
        if (current) fail(true)
      },
    )
    return () => {
      current = false
      task.destroy()
    }
  }, [src])
  useEffect(() => {
    if (!pdf || failed) return
    const el = canvas.current
    const container = el.parentElement
    let current = true,
      task
    pdf
      .getPage(number)
      .then((p) => {
        if (!current) return
        const base = p.getViewport({ scale: 1 })
        const factor = Math.min(1800 / base.width, Math.sqrt(6000000 / (base.width * base.height)))
        const viewport = p.getViewport({ scale: factor })
        el.width = Math.ceil(viewport.width)
        el.height = Math.ceil(viewport.height)
        container.scrollTop = 0
        task = p.render({ canvas: el, viewport })
        return task.promise
      })
      .catch(() => {
        if (current) fail(true)
      })
    return () => {
      current = false
      task?.cancel()
    }
  }, [pdf, number, failed])
  if (failed)
    return <p role="alert">{t('PDF konnte nicht angezeigt werden.', 'Unable to display PDF.')}</p>
  return (
    <div className="pdf-reader" style={{ height }}>
      {pdf ? (
        <>
          <div className="media-controls">
            <button
              type="button"
              disabled={number === 1}
              title={t('Vorherige Seite', 'Previous page')}
              onClick={() => page(number - 1)}
            >
              <ChevronLeft />
            </button>
            <span>
              {number} / {pdf.numPages}
            </span>
            <button
              type="button"
              disabled={number === pdf.numPages}
              title={t('Nächste Seite', 'Next page')}
              onClick={() => page(number + 1)}
            >
              <ChevronRight />
            </button>
            <button
              type="button"
              disabled={scale <= 0.5}
              title={t('Verkleinern', 'Zoom out')}
              onClick={() => zoom(scale - 0.25)}
            >
              <ZoomOut />
            </button>
            <span>{scale * 100}%</span>
            <button
              type="button"
              disabled={scale >= 3}
              title={t('Vergrößern', 'Zoom in')}
              onClick={() => zoom(scale + 0.25)}
            >
              <ZoomIn />
            </button>
          </div>
          <div className="pdf-scroll">
            <canvas
              ref={canvas}
              aria-label={t('PDF-Seite ', 'PDF page ') + number}
              style={{ width: scale * 100 + '%' }}
            />
          </div>
        </>
      ) : (
        <small>{t('PDF wird geladen …', 'Loading PDF…')}</small>
      )}
    </div>
  )
}
