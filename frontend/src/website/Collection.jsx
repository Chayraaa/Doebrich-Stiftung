import { Select } from '@/components/ui/select'
import { Cards } from './Cards'
import { useFoundation } from './foundation'
import { useSearchParams } from 'react-router-dom'
import { ArrowUpRight, Search } from 'lucide-react'
import { types, places, eventGroup } from './catalog'
import { RevistaIntro } from './Information'

const formats = ['revista', 'yearly_report', 'travel_report']
const normalize = (s) =>
  s
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ß/g, 'ss')
    .trim()
export default function Collection({ items, mode, initial }) {
  const { site_settings: site } = useFoundation()
  const [params, change] = useSearchParams()
  const profile = mode === 'profile'
  const library = mode === 'library'
  const news = mode === 'news'
  const filter = params.get('art') ?? initial ?? ''
  const query = params.get('q') || ''
  const country = params.get('land') || ''
  const term = normalize(query)
  function update(key, value) {
    const next = new URLSearchParams(params)
    if (key !== 'seite') next.delete('seite')
    if (key === 'art' && !profile) next.delete('land')
    next.set(key, value)
    change(next, { replace: key === 'q', preventScrollReset: true })
  }
  const choices = profile
    ? { current: 'Aktuell', former: 'Ehemalig' }
    : Object.fromEntries(
        (library ? formats : news ? ['news', 'foundation_news', 'event'] : []).map((t) => [
          t,
          types[t],
        ]),
      )
  const countries = [
    ...new Set(items.filter((n) => !filter || profile || n.type === filter).flatMap(places)),
  ].sort((a, b) => a.localeCompare(b, 'de'))
  const filtered = items.filter(
    (n) =>
      (!filter || (profile ? (n.former ? 'former' : 'current') : n.type) === filter) &&
      (!country || places(n).includes(country)) &&
      (!term ||
        normalize(
          [
            n.title,
            n.excerpt,
            n.year,
            n.date,
            types[n.type],
            n.search,
            n.details?.location,
            ...places(n),
          ].join(' '),
        ).includes(term)),
  )
  if (mode === 'events' || filter === 'event') {
    filtered.sort((a, b) => {
      const early = eventGroup(a) === 'Bevorstehend und laufend'
      const later = eventGroup(b) === 'Bevorstehend und laufend'
      return early === later
        ? (Date.parse(a.stamp) - Date.parse(b.stamp)) * (early ? 1 : -1)
        : early
          ? -1
          : 1
    })
  }
  const max = Math.ceil(filtered.length / 12)
  const page = Math.max(1, Math.min(max, parseInt(params.get('seite'), 10) || 1))
  const visible = filtered.slice((page - 1) * 12, page * 12)
  return (
    <>
      <div className="collection-bar">
        {Object.keys(choices).length > 0 && (
          <div className="web-filters">
            {Object.entries({ '': 'Alle', ...choices }).map(([value, label]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => update('art', value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {countries.length > 0 && mode !== 'search' && (
          <Select
            label="Land"
            value={country}
            onChange={(v) => update('land', v)}
            options={[['', 'Alle Länder'], ...countries.map((c) => [c, c])]}
          />
        )}
        <label className="web-field">
          <Search />
          <input
            autoFocus={mode === 'search'}
            type="search"
            aria-label="Suche"
            placeholder={
              profile
                ? 'Name suchen'
                : mode === 'search'
                  ? 'Website durchsuchen'
                  : 'Titel oder Jahr suchen'
            }
            value={query}
            onChange={(e) => update('q', e.target.value)}
          />
        </label>
      </div>
      {library && filter === 'revista' && <RevistaIntro />}
      <p className="hit-count" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? 'Eintrag' : 'Einträge'}
      </p>
      <Cards items={visible} mode={mode} filter={filter} first={page === 1} />
      {max > 1 && (
        <div className="web-pages">
          <button disabled={page <= 1} onClick={() => update('seite', page - 1)}>
            Zurück
          </button>
          Seite {page} von {max}
          <button disabled={page >= max} onClick={() => update('seite', page + 1)}>
            Weiter
          </button>
        </div>
      )}
      {library && (
        <div className="info-links">
          <a href={site?.downloads_path || '/de/download'}>
            Flyer und weitere Downloads <ArrowUpRight />
          </a>
          {site?.supplements?.map((s) => (
            <a key={s.issue} href={s.path}>
              Ergänzende Dokumente zur Revista {s.issue} <ArrowUpRight />
            </a>
          ))}
        </div>
      )}
    </>
  )
}
