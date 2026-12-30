import { createElement, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, FileText, Download, X, ArrowLeft, ArrowRight } from 'lucide-react'

export function Gallery({ children }) {
  const dialog = useRef(null)
  const [images, setImages] = useState([])
  const [current, select] = useState(0)
  function open(event) {
    const link = event.target.closest('a')
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
    const photos = Array.from(
      event.currentTarget.querySelectorAll('a[href^="/archiv/"],a[data-photo]'),
    ).filter((el) => el.hasAttribute('data-photo') || /\.(jpe?g|png|gif|bmp)$/i.test(el.href))
    if (!photos.includes(link)) return
    event.preventDefault()
    setImages(photos.map((el) => ({ src: el.href, alt: el.querySelector('img')?.alt || '' })))
    select(photos.indexOf(link))
    dialog.current.showModal()
  }
  function move(step) {
    select((index) => (index + step + images.length) % images.length)
  }
  return (
    <>
      <div className="web-prose" onClick={open}>
        {children}
      </div>
      <dialog
        className="web-gallery"
        ref={dialog}
        aria-label="Bildergalerie"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          if (e.key === 'ArrowLeft') move(-1)
        }}
      >
        {images[current] && <img {...images[current]} alt={images[current].alt} />}
        <div>
          <button aria-label="Schließen" onClick={() => dialog.current.close()}>
            <X />
          </button>
          {images.length > 1 && (
            <>
              <button aria-label="Vorheriges Foto" onClick={() => move(-1)}>
                <ArrowLeft />
              </button>
              <span aria-live="polite">
                {current + 1} / {images.length}
              </span>
              <button aria-label="Nächstes Foto" onClick={() => move(1)}>
                <ArrowRight />
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  )
}

function Picture({ src, alt }) {
  const [failed, set] = useState(false)
  if (failed) return alt ? <span>{alt}</span> : null
  return <img loading="lazy" src={src} alt={alt} onError={() => set(true)} />
}

function Attachment({ src, name, mime, display = 'embed', height }) {
  const video = mime === 'video/mp4' || src.endsWith('.mp4')
  const pdf = mime === 'application/pdf' || src.endsWith('.pdf')
  const download = display === 'download'
  return (
    <div className="web-file">
      {display === 'embed' &&
        (video ? (
          <video controls preload="metadata" src={src} />
        ) : pdf ? (
          <iframe
            loading="lazy"
            src={src + '#zoom=page-fit&view=Fit'}
            style={height && height !== 500 ? { height: Math.min(height, 1200) } : undefined}
            title={name || 'PDF-Dokument'}
          />
        ) : null)}
      <a href={download ? src + '/download' : src} target="_blank" rel="noopener noreferrer">
        {download ? <Download /> : <FileText />}
        {name?.replace(/\(PDF\)\.pdf$/i, '(PDF)') || (pdf ? 'PDF öffnen' : 'Video öffnen')}
        <ArrowUpRight />
      </a>
    </div>
  )
}

const tags = {
  h1: 'h2',
  h2: 'h2',
  h3: 'h3',
  h4: 'h3',
  h5: 'h3',
  h6: 'h3',
  p: 'div',
  b: 'strong',
  strong: 'strong',
  em: 'em',
  i: 'i',
  li: 'li',
  ol: 'ol',
  ul: 'ul',
  blockquote: 'blockquote',
  tr: 'div',
  table: 'div',
  td: 'div',
  th: 'div',
}

export function Archive({ nodes }) {
  return nodes.map((node, i) => {
    if (typeof node === 'string') return node
    const [tag, a, b] = node
    if (tag === 'img') return <Picture key={i} src={a} alt={b} />
    if (tag === 'file') return <Attachment key={i} src={a} />
    if (tag === 'br' || tag === 'hr') return createElement(tag, { key: i })
    if (tag === 'a') {
      const label = <Archive nodes={b} />
      if (a.startsWith('/de/') || a === '/' || a === '/login')
        return (
          <Link key={i} to={a}>
            {label}
          </Link>
        )
      return (
        <a key={i} href={a} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      )
    }
    if (!Object.hasOwn(tags, tag)) return null
    return createElement(tags[tag], { key: i, className: 'web-' + tag }, <Archive nodes={a} />)
  })
}

const elements = {
  paragraph: 'div',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
  blockquote: 'blockquote',
  codeBlock: 'pre',
  table: 'table',
  tableRow: 'tr',
  tableHeader: 'th',
  tableCell: 'td',
  doc: 'div',
}
const marks = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 's',
  highlight: 'mark',
  code: 'code',
}
export function Document({ node }) {
  if (!node) return null
  const { type, content, attrs = {}, text } = node
  if (type === 'text')
    return (node.marks || []).reduce((child, mark) => {
      const href = mark.attrs?.href?.replace(
        /^https?:\/\/(?:www\.)?doebrich-stiftung\.de\/pages\//i,
        '/pages/',
      )
      if (mark.type === 'link' && /^(https?:|mailto:|tel:|\/[^/])/i.test(href))
        return (
          <a href={href} rel="noreferrer">
            {child}
          </a>
        )
      return Object.hasOwn(marks, mark.type) ? createElement(marks[mark.type], null, child) : child
    }, text)
  if (type === 'gallery')
    return (
      <Gallery>
        <div className="page-album">
          {content.map(({ attrs }, i) => {
            const src = '/media/' + Number(attrs.mediaId)
            return (
              <a
                key={i}
                data-photo=""
                href={src}
                aria-label={attrs.alt || attrs.name || 'Bild ' + (i + 1)}
              >
                <Picture src={src + '/thumbnail'} alt={attrs.alt || ''} />
              </a>
            )
          })}
        </div>
      </Gallery>
    )
  if (type === 'hardBreak') return <br />
  if (type === 'horizontalRule') return <hr />
  if (['image', 'file', 'attachment'].includes(type)) {
    const src = '/media/' + Number(attrs.mediaId)
    return (
      <div style={{ width: Math.min(100, Number(attrs.widthPercent) || 100) + '%' }}>
        {type === 'image' && attrs.display !== 'download' && attrs.display !== 'preview' ? (
          <Picture src={src} alt={attrs.alt || ''} />
        ) : (
          <Attachment
            src={src}
            name={attrs.name}
            mime={attrs.mimeType}
            display={attrs.display}
            height={attrs.readerHeight}
          />
        )}
      </div>
    )
  }
  const tag =
    type === 'heading'
      ? attrs.level <= 2
        ? 'h2'
        : 'h3'
      : Object.hasOwn(elements, type)
        ? elements[type]
        : 'div'
  const children = content?.map((child, i) => <Document key={i} node={child} />)
  return createElement(
    tag,
    {
      style: { textAlign: attrs.textAlign },
      className: type === 'paragraph' ? 'web-p' : undefined,
      colSpan: attrs.colspan,
      rowSpan: attrs.rowspan,
    },
    tag === 'table' ? <tbody>{children}</tbody> : children,
  )
}
