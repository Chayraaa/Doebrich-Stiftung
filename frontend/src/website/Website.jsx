import eventReports from './eventReports.json'
import { FoundationContext, legalNodes, useFoundation } from './foundation'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { Footer, Header } from './Navigation'
import Home from './Home'
import { Archive, Gallery } from './content'
import { preferredLanguage, releases, countries, churches, managedPage } from './catalog'
import './website.css'

import { Information } from './Information'
import Live, { Article } from './Live'
import Collection from './Collection'
import Contact from './Contact'
import './structure.css'
import './cards.css'
const pathOf = (path) => (path ? '/de/' + path : '/')
function useArchiveFile(file) {
  const [result, set] = useState()
  useEffect(() => {
    if (!file) return
    const ctrl = new AbortController()
    fetch(file, { signal: ctrl.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then(set)
      .catch(() => {
        if (!ctrl.signal.aborted) set(null)
      })
    return () => ctrl.abort()
  }, [file])
  return result
}
const normalize = (value) =>
  value
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ß/g, 'ss')
    .trim()
const info = {
  'die-stiftung': 'Die Stiftung',
  stipendiatinnen: 'Stipendien',
  partnerkirchen: 'Partnerkirchen',
  spenden: 'Spenden',
  transparenz: 'Transparenz',
  'die-stiftung/gremien': 'Vorstand und Beirat',
}
const titles = {
  ...info,
  aktuelles: 'Aktuelles',
  veroeffentlichungen: 'Veröffentlichungen',
  suche: 'Suche',
  'datenschutz/sitemap': 'Sitemap',
  profile: 'Geförderte Personen',
  kirchen: 'Kirchen vor Ort',
  seiten: 'Weitere Seiten',
  'die-stiftung/stiftungsleben': 'Stiftungsleben',
  download: 'Downloads',
  'datenschutz/kontakt': 'Kontakt',
}
const aliases = {
  publikationen: 'veroeffentlichungen',
  'die-stiftung/praeambel': 'die-stiftung',
  'die-stiftung/rechtsform': 'die-stiftung',
  'die-stiftung/stiftungszweck': 'die-stiftung',
  veranstaltungen: 'aktuelles?art=event',
}
const library = {
  'die-stiftung/jahresberichte': 'yearly_report',
  'partnerkirchen/reiseberichte': 'travel_report',
  revista: 'revista',
  veroeffentlichungen: '',
}
function legacyTarget(path, archive, live) {
  if (Object.hasOwn(eventReports, path)) {
    const match = live.find(
      (item) =>
        item.type === 'event' &&
        item.details?.start_date &&
        new Date(item.details.start_date).toLocaleDateString('sv-SE', {
          timeZone: 'Europe/Berlin',
        }) === eventReports[path],
    )
    return match?.path || 'aktuelles?art=event'
  }
  if (Object.hasOwn(aliases, path)) return aliases[path]
  const parts = path.split('/')
  const title = archive[path]?.title || ''
  if (path.startsWith('stipendiatinnen/') && parts.length < 5) {
    const country = parts[2]
      ?.replace(/^aus-/, '')
      .split('-')
      .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
      .join(' ')
    const profile =
      parts[3] &&
      live.find(
        (p) =>
          p.type === 'scholarship_profile' &&
          normalize(p.title) === normalize(title.replace('*', '') + ' (' + country + ')'),
      )
    return (
      profile?.path ||
      'profile?art=' +
        (parts[1].startsWith('ehemalige') ? 'former' : 'current') +
        (country ? '&land=' + encodeURIComponent(country) : '')
    )
  }
  if (path.startsWith('partnerkirchen/') && !['reiseberichte', 'cilca-gesamt'].includes(parts[1])) {
    const code = churches[countries.map((n) => n.toLowerCase().replace(' ', '-')).indexOf(parts[1])]
    return (
      live.find((p) => p.type === 'church_information' && p.title.includes('(' + code + ')'))
        ?.path || 'partnerkirchen'
    )
  }
  if (
    path.startsWith('die-stiftung/jahresberichte/') ||
    path.startsWith('partnerkirchen/reiseberichte/')
  ) {
    const section = parts.slice(0, 2).join('/')
    return (
      live.find((p) => p.type === library[section] && String(p.year) === path.slice(-4))?.path ||
      section
    )
  }
  if (path.startsWith('revista/') && parts.length <= 3) {
    const year = title.match(/20\d{2}/)?.[0]
    if (!year || parts.length === 2) return 'revista'
    const winter = /dezember|diciembre/i.test(title)
    return (
      live.find(
        (p) =>
          p.type === 'revista' && String(p.year) === year && /dezember/i.test(p.title) === winter,
      )?.path || 'revista'
    )
  }
  if (path.startsWith('aktuelles/'))
    return live.find((p) => normalize(p.title) === normalize(title))?.path || 'aktuelles'
}
function Page({ path, archive, live, ready, language }) {
  const { foundation, donations } = useFoundation()
  const page = Object.hasOwn(archive, path) ? archive[path] : null
  const managed = managedPage(path)
  const id = managed
    ? live.find((row) => row.type === 'page' && row.details?.identifier === path)?.id
    : path.match(/^beitrag\/(\d+)/)?.[1]
  const isInfo = Object.hasOwn(info, path)
  const isLibrary = Object.hasOwn(library, path)
  const search = path === 'suche' || path === 'datenschutz/sitemap'
  const title = isLibrary
    ? 'Veröffentlichungen'
    : Object.hasOwn(titles, path)
      ? titles[path]
      : page?.title || 'Seite nicht gefunden'
  const corpus = useArchiveFile(search ? '/stiftungsarchiv/suche.json' : null)
  const target = legacyTarget(path, archive, live)
  const body = useArchiveFile(
    page && !managed && !target && !isInfo && !isLibrary && path !== 'die-stiftung/stiftungsleben'
      ? page.file
      : null,
  )
  useEffect(() => {
    document.title =
      path && !id
        ? title + ' · Döbrich-Stiftung'
        : 'Döbrich-Stiftung für Jugendliche in Zentralamerika'
  }, [path, title, id])
  const news = live
    .filter((p) => ['event', 'news', 'foundation_news'].includes(p.type))
    .sort((a, b) => Date.parse(b.stamp) - Date.parse(a.stamp))
  if (!path) return <Home news={news} />
  if (managed && !id) return ready ? <p>Diese Seite ist derzeit nicht veröffentlicht.</p> : null
  if (id)
    return (
      <article className="web-article reading">
        <Live key={id} id={id} language={language} />
      </article>
    )
  if (target) return ready ? <Navigate replace to={pathOf(target)} /> : null
  let content
  let wide = path !== 'datenschutz/kontakt'
  if (isInfo) content = <Information path={path} live={live} />
  else if (isLibrary) {
    const books = live
      .filter((p) => ['yearly_report', 'travel_report', 'revista'].includes(p.type))
      .sort(
        (a, b) =>
          (b.year || 0) - (a.year || 0) ||
          (b.details.issue_number || 0) - (a.details.issue_number || 0),
      )
    content = <Collection items={books} mode="library" initial={library[path]} />
  } else if (path === 'aktuelles') content = <Collection items={news} mode="news" />
  else if (path === 'profile')
    content = (
      <Collection
        mode="profile"
        items={live
          .filter((p) => p.type === 'scholarship_profile')
          .sort((a, b) => a.title.localeCompare(b.title, 'de'))}
      />
    )
  else if (path === 'kirchen' || path === 'seiten')
    content = (
      <Collection
        items={live.filter((p) => p.type === (path === 'kirchen' ? 'church_information' : 'page'))}
        mode={path === 'kirchen' ? 'churches' : 'directory'}
      />
    )
  else if (path === 'die-stiftung/stiftungsleben') {
    const years = Object.entries(archive)
      .filter(([k]) => k.startsWith(path + '/') && k.split('/').length === 3)
      .sort((a, b) => b[0].localeCompare(a[0]))
    content = (
      <>
        <Collection items={news.filter((n) => n.type === 'event')} mode="events" />
        <h2>Berichte und Fotogalerien</h2>
        <div className="year-links">
          {years.map(([k]) => (
            <Link key={k} to={pathOf(k)}>
              {k.slice(-4)}
            </Link>
          ))}
        </div>
      </>
    )
  } else if (search) {
    const links = Object.entries(titles)
      .filter(([key]) => !managedPage(key))
      .filter(([key]) => !['suche', 'datenschutz/sitemap'].includes(key))
      .map(([key, title]) => ({ path: key, title, group: 'Bereiche' }))
    const extras = Object.entries(archive)
      .filter(
        ([k]) =>
          !managedPage(k) &&
          !Object.hasOwn(titles, k) &&
          !Object.hasOwn(library, k) &&
          !legacyTarget(k, archive, live) &&
          !k.startsWith('aktuelles/'),
      )
      .map(([k, p]) => ({ path: k, title: p.title, group: 'Archiv', search: corpus?.[k] }))
    content = <Collection mode="search" items={[...links, ...live, ...extras]} />
  } else if (path === 'datenschutz/kontakt') content = <Contact />
  else if (path === 'spenden/wecanhelp')
    content = donations?.wecanhelp_url ? (
      <a className="more-link" href={donations.wecanhelp_url}>
        Spendenformular bei WeCanHelp öffnen
      </a>
    ) : (
      <Link to="/de/spenden">Zu den Spendenmöglichkeiten</Link>
    )
  else if (page) {
    wide = false
    const children = Object.entries(archive).filter(
      ([k]) => k.split('/').slice(0, -1).join('/') === path,
    )
    content = (
      <>
        {children.length > 0 && (
          <div className="info-links">
            {children.map(([k, p]) => (
              <Link key={k} to={pathOf(k)}>
                {p.title}
                <ArrowRight />
              </Link>
            ))}
          </div>
        )}
        {body ? (
          <Gallery>
            <Archive
              nodes={legalNodes(path, body, foundation).filter(
                (n) => !(children.length && JSON.stringify(n).includes('["ul"')),
              )}
            />
          </Gallery>
        ) : body === null ? (
          <p>Der Inhalt konnte nicht geladen werden.</p>
        ) : null}
      </>
    )
  } else content = <Link to="/">Zur Startseite</Link>
  return (
    <article className={'web-article ' + (wide ? 'hub' : 'reading')}>
      <div className="web-crumb">
        <Link to="/">Startseite</Link>
        <ChevronRight />
        <span>{title}</span>
      </div>
      {!isInfo && <h1>{title}</h1>}
      {content}
    </article>
  )
}
const scrollPositions = new Map()
export default function Website({ preview = false }) {
  const [draft, setDraft] = useState(null)
  const location = useLocation()
  const organization = useArchiveFile('/api/public/foundation')
  const [choice, choose] = useState(() => localStorage.getItem('publicLanguage') || '')
  const languages = organization?.languages || [{ code: 'de', native_name: 'Deutsch' }]
  const language = organization === undefined ? '' : preferredLanguage(languages, choice)
  function changeLanguage(code) {
    if (code) localStorage.setItem('publicLanguage', code)
    else localStorage.removeItem('publicLanguage')
    choose(code)
  }
  const archive = useArchiveFile(preview ? null : '/stiftungsarchiv/index.json')
  const [live, release] = useState(null)
  const [offline, warn] = useState(false)
  const path = location.pathname.replace(/^\/(pages\/)?(de\/)?/, '').replace(/\.php$|\/$/, '')
  useLayoutEffect(() => {
    const root = document.documentElement
    const { lang, title, theme } = {
      lang: root.lang,
      title: document.title,
      theme: root.dataset.theme,
    }
    root.lang = 'de'
    root.dataset.theme = 'light'
    return () => {
      root.lang = lang
      document.title = title
      root.dataset.theme = theme || 'light'
    }
  }, [])
  const number = new URLSearchParams(location.search).get('seite')
  const ready = !!(archive && live)
  useLayoutEffect(() => {
    if (!ready) return
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    const key = window.history.state?.key || 'default'
    window.scrollTo(0, scrollPositions.get(key) ?? 0)
    const save = () => {
      scrollPositions.set(window.history.state?.key || 'default', window.scrollY)
      if (scrollPositions.size > 100) scrollPositions.delete(scrollPositions.keys().next().value)
    }
    window.addEventListener('scroll', save, { passive: true })
    return () => {
      window.removeEventListener('scroll', save)
      history.scrollRestoration = previous
    }
  }, [path, number, ready])
  useEffect(() => {
    if (preview) {
      function receive(event) {
        if (
          event.source === window.parent &&
          event.origin === window.location.origin &&
          event.data?.type === 'editor-draft'
        )
          setDraft(event.data.item)
      }
      window.addEventListener('message', receive)
      window.parent.postMessage('preview-ready', window.location.origin)
      return () => window.removeEventListener('message', receive)
    }
    if (!language) return
    const controller = new AbortController()
    const signal = controller.signal
    releases(signal, undefined, language)
      .then((rows) => {
        if (!signal.aborted) {
          release(rows)
          warn(false)
        }
      })
      .catch(() => {
        if (!signal.aborted) warn(true)
      })
    return () => controller.abort()
  }, [preview, language])
  if (location.pathname.startsWith('/pages/'))
    return (
      <Navigate replace to={path === 'intern' ? '/login' : path === 'home' ? '/' : pathOf(path)} />
    )
  return (
    <FoundationContext.Provider value={organization}>
      <div
        className="website"
        onClickCapture={
          preview
            ? (e) => {
                if (e.target.closest('a:not([data-photo])')) {
                  e.preventDefault()
                  e.stopPropagation()
                }
              }
            : undefined
        }
      >
        <Header
          languages={languages}
          language={language}
          choice={choice}
          onLanguage={changeLanguage}
        />
        <main className="web-wrap">
          {preview ? (
            draft && (
              <article className="web-article reading">
                <Article item={draft} />
              </article>
            )
          ) : archive && language ? (
            <Page
              key={path}
              path={path}
              language={language}
              archive={archive}
              live={live || []}
              ready={live !== null || offline}
            />
          ) : !path ? (
            <Home news={[]} />
          ) : null}
          {(offline || organization === null || archive === null) && (
            <p role="status">
              Ein Teil der Inhalte konnte nicht geladen werden.{' '}
              <button onClick={() => window.location.reload()}>Erneut versuchen</button>
            </p>
          )}
        </main>
        <Footer />
      </div>
    </FoundationContext.Provider>
  )
}
