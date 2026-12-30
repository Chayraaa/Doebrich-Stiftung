import { ReferenceSummary } from './Information'
import { useFoundation } from './foundation'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { releases, sections, types } from './catalog'
import { Document } from './content'
const pathOf = (path) => '/de/' + path
export default function Live({ id, language }) {
  const [item, set] = useState()
  useEffect(() => {
    const controller = new AbortController()
    releases(controller.signal, id, language)
      .then((rows) => {
        if (!controller.signal.aborted) set(rows[0] || null)
      })
      .catch(() => {
        if (!controller.signal.aborted) set(null)
      })
    return () => controller.abort()
  }, [id, language])
  useEffect(() => {
    if (item) document.title = item.title + ' · Döbrich-Stiftung'
  }, [item])
  if (!item)
    return <p>{item === null ? 'Dieser Beitrag ist nicht verfügbar.' : 'Beitrag wird geladen …'}</p>
  return <Article item={item} />
}
export function Article({ item }) {
  const { site_settings: site } = useFoundation()
  const d = item.details || {}
  const blocks = item.content?.content || []
  const content = blocks.filter((b, i) => {
    if (
      item.type === 'event' &&
      b.type === 'paragraph' &&
      b.content
        ?.map((c) => c.text)
        .join('')
        .trim() === item.title
    )
      return false
    if (
      i === 0 &&
      [item.title, item.date].includes(
        b.content
          ?.map((c) => c.text)
          .join('')
          .trim(),
      )
    )
      return false
    return !(b.type === 'image' && d.thumbnail_id === b.attrs?.mediaId)
  })
  const downloads = d.identifier === 'download'
  const rules = d.identifier === 'die-stiftung/stiftungszweck/vergabeordnung-2023'
  const summary = rules || d.identifier === 'partnerkirchen/cilca-gesamt'
  const rendered = content.map((block, i) => (
    <div key={i} id={'abschnitt-' + i}>
      {downloads && block.type === 'file' && block.attrs?.mimeType === 'application/pdf' ? (
        <div className="download-row">
          <Document node={{ ...block, attrs: { ...block.attrs, display: 'preview' } }} />
          <a href={'/media/' + block.attrs.mediaId + '/download'}>PDF herunterladen</a>
        </div>
      ) : (
        <Document node={block} />
      )}
    </div>
  ))
  const profile = item.type === 'scholarship_profile'
  const headings = content.flatMap((block, index) => {
    if (block.type !== 'heading' || block.attrs?.level > 2) return []
    const label = block.content
      ?.map((c) => c.text)
      .join('')
      .trim()
    return label ? [{ index, label }] : []
  })
  const outline = headings.length >= 3 && !profile
  return (
    <div className={outline ? 'long-report' : ''}>
      <Link className="web-back" to={pathOf(sections[item.type])}>
        {types[item.type]}
      </Link>
      <h1 lang={item.language_code}>{item.title}</h1>
      <div className="report-layout">
        {outline && (
          <nav aria-label="Abschnitte">
            <strong>In diesem Bericht</strong>
            {headings.map(({ index, label }) => (
              <a key={index} href={'#abschnitt-' + index}>
                {label}
              </a>
            ))}
          </nav>
        )}
        <div className="web-prose" lang={item.language_code}>
          {['news', 'foundation_news', 'event'].includes(item.type) && (
            <span className="web-meta">
              {item.date} {d.location}
            </span>
          )}
          {profile ? (
            <Profile blocks={content} />
          ) : summary ? (
            <ReferenceSummary rules={rules}>{rendered}</ReferenceSummary>
          ) : (
            rendered
          )}
          {item.type === 'revista' &&
            site?.supplements
              ?.filter((s) => s.issue === Number(d.issue_number))
              .map((s) => (
                <a key={s.issue} href={s.path}>
                  Weitere Dokumentation zur Revista {s.issue}
                </a>
              ))}
        </div>
      </div>
    </div>
  )
}

function Profile({ blocks }) {
  const start = blocks.findIndex(
    (n) => n.type === 'heading' && n.content?.[0]?.text?.trim() === 'Steckbrief',
  )
  let end = start + 1
  if (start >= 0)
    while (
      blocks[end]?.type === 'paragraph' &&
      blocks[end].content?.[0]?.text?.trim().endsWith(':')
    )
      end++
  if (end === start + 1) return <Document node={{ type: 'doc', content: blocks }} />
  return (
    <>
      <dl className="profile-facts">
        {blocks.slice(start + 1, end).map((b, i) => (
          <div key={i}>
            <dt>{b.content[0].text.trim().slice(0, -1)}</dt>
            <dd>
              {b.content.slice(1).map((n, j) => (
                <Document key={j} node={n} />
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <Document
        node={{ type: 'doc', content: [...blocks.slice(0, start), ...blocks.slice(end)] }}
      />
    </>
  )
}
