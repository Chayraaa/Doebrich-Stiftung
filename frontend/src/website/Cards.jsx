import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, BookOpen, Download, FileText, Images, MapPin } from 'lucide-react'
import { types, places, eventGroup } from './catalog'
import { useFoundation } from './foundation'

const href = (item) => '/de/' + item.path
const date = (value) => new Date(value).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' })
export function Thumbnail({ id, fallback = null }) {
  const [failed, setFailed] = useState(null)
  if (!id || failed === id) return fallback
  return (
    <img
      loading="lazy"
      onLoad={(e) => {
        const img = e.currentTarget
        img.classList.toggle('upright', img.naturalWidth <= img.naturalHeight * 1.1)
      }}
      decoding="async"
      src={'/media/' + id + '/thumbnail'}
      alt=""
      onError={() => setFailed(id)}
    />
  )
}

function Profile({ item, showStatus }) {
  const country = places(item)[0]
  const title = item.title.endsWith(' (' + country + ')')
    ? item.title.slice(0, -country.length - 3)
    : item.title
  const initials = title
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  const { start_year: start, end_year: end } = item
  const period =
    start && end
      ? start === end
        ? String(start)
        : start + ' – ' + end
      : start && !item.former
        ? 'Seit ' + start
        : end
          ? 'Bis ' + end
          : start
            ? 'Beginn ' + start
            : ''
  return (
    <Link className="person-tile" to={href(item)}>
      <span className="person-photo" aria-hidden="true">
        <Thumbnail id={item.cover_id} fallback={initials} />
      </span>
      <div>
        <h3>{title}</h3>
        <div className="person-place">{country}</div>
        <small>
          {[showStatus && (item.former ? 'Ehemalig' : 'Aktuell'), period]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </div>
      <ArrowUpRight />
    </Link>
  )
}

export function PartnerCards({ items, profiles = [] }) {
  return (
    <div className="partner-tiles">
      {items.map((item) => {
        const country = places(item)[0]
        const count = profiles.filter(
          (p) => p.details?.church_id === item.details?.church_id && item.details?.church_id,
        ).length
        const short = item.abbreviation
        return (
          <article key={item.path}>
            <div className="church-symbol">
              <Thumbnail id={item.cover_id} fallback={short} />
            </div>
            <div>
              <small>{[country, short].filter(Boolean).join(' · ')}</small>
              <h3>
                <Link to={href(item)}>
                  {short && item.title.endsWith(' (' + short + ')')
                    ? item.title.slice(0, -short.length - 3)
                    : item.title}{' '}
                  <ArrowUpRight />
                </Link>
              </h3>
              {country && (
                <Link
                  className="partner-link"
                  to={'/de/profile?land=' + encodeURIComponent(country)}
                >
                  Profile aus {country}
                </Link>
              )}
              {!!count && (
                <p>
                  {count} {count === 1 ? 'zugeordnetes Profil' : 'zugeordnete Profile'}
                </p>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function Pdf({ item }) {
  return item.pdf_id ? (
    <a
      className="pdf-action"
      aria-label={item.title + ' als PDF herunterladen'}
      href={'/media/' + item.pdf_id + '/download'}
    >
      <Download /> PDF
    </a>
  ) : null
}

function Publication({ item }) {
  const { site_settings: site } = useFoundation()
  if (item.type === 'yearly_report')
    return (
      <article className="annual-row">
        <Link to={href(item)}>
          <FileText />
          <h3>{item.title}</h3>
          <ArrowUpRight />
        </Link>
        <Pdf item={item} />
      </article>
    )
  const issue = item.details.issue_number
  const supplements = site?.supplements?.filter((s) => Number(s.issue) === Number(issue)) || []
  return (
    <article className="issue">
      <Link to={href(item)}>
        <div className="issue-page">
          <Thumbnail id={item.pdf_id || item.cover_id} fallback={<BookOpen />} />
        </div>
        <h3>{item.title}</h3>
      </Link>
      <div className="issue-actions">
        <Pdf item={item} />
        {supplements.map((s) => (
          <a key={s.path} href={s.path}>
            Zusatzmaterial <ArrowUpRight />
          </a>
        ))}
      </div>
    </article>
  )
}

function Story({ item, feed }) {
  const event = item.type === 'event',
    trip = item.type === 'travel_report'
  const d = item.details || {}
  const cover = item.cover_id || d.thumbnail_id
  const calendar = event && d.start_date
  const dates = trip
    ? [d.travel_start, d.travel_end].filter(Boolean).map(date).join(' – ')
    : item.date
  return (
    <article className={'story-row ' + (trip ? 'trip' : '')}>
      <Link to={href(item)}>
        {calendar && (
          <time dateTime={d.start_date}>
            <b>{item.date.split('.')[0]}</b>
            {new Date(d.start_date).toLocaleDateString('de-DE', {
              month: 'short',
              timeZone: 'Europe/Berlin',
            })}
          </time>
        )}
        {(cover || (trip && item.pdf_id)) && (
          <div className={'story-thumb' + (!cover ? ' document-cover' : '')}>
            <Thumbnail id={cover || item.pdf_id} />
          </div>
        )}
        <div className="story-text">
          <small>{[feed && types[item.type], dates].filter(Boolean).join(' · ')}</small>
          <h3>{item.title}</h3>
          {(d.location || item.countries?.length > 0) && (
            <span className="place">
              <MapPin />
              {d.location || item.countries.join(' · ')}
            </span>
          )}
          {item.excerpt && <p>{item.excerpt}</p>}
          {!!item.photo_count && (
            <span className="place">
              <Images />
              {item.photo_count} Bilder
            </span>
          )}
        </div>
        <ArrowUpRight />
      </Link>
    </article>
  )
}

export function Cards({ items, mode, filter, first }) {
  if (mode === 'profile')
    return (
      <div className="person-tiles">
        {items.map((item) => (
          <Profile key={item.path} item={item} showStatus={!filter} />
        ))}
      </div>
    )
  if (mode === 'churches') return <PartnerCards items={items} />
  if (mode === 'directory' || mode === 'search')
    return (
      <div className="collection">
        {items.map((item) => (
          <Link key={item.path} to={href(item)}>
            <div>
              <small>{types[item.type] || item.group}</small>
              <h3>{item.title}</h3>
            </div>
            <ArrowUpRight />
          </Link>
        ))}
      </div>
    )
  const events = mode === 'events' || filter === 'event'
  const grouped = events || ['revista', 'travel_report'].includes(filter)
  const feed = mode === 'news' && !events
  const groups = new Map()
  for (const item of items) {
    const key = grouped ? (events ? eventGroup(item) : item.year || 'Weitere Berichte') : ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return (
    <div className={'collection-sections' + (filter === 'revista' ? ' issue-years' : '')}>
      {[...groups].map(([key, rows]) => (
        <section key={key}>
          {key && <h2>{key}</h2>}
          <div
            className={
              filter === 'revista'
                ? 'issue-shelf'
                : filter === 'travel_report'
                  ? 'travel-grid'
                  : mode === 'library' && !filter
                    ? 'mixed-issues'
                    : feed && first
                      ? 'story-feed'
                      : 'story-stack'
            }
          >
            {rows.map((item) =>
              ['yearly_report', 'revista'].includes(item.type) ? (
                <Publication item={item} key={item.path} />
              ) : (
                <Story key={item.path} item={item} feed={feed} />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
