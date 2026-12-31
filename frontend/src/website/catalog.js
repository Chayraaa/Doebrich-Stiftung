import eventReports from './eventReports.json'
import managedPages from './managedPages.json'
export const managedPage = (path) => managedPages.includes(path)
export const types = {
  news: 'Neuigkeiten',
  foundation_news: 'Stiftungsneuigkeiten',
  event: 'Veranstaltungen',
  yearly_report: 'Jahresberichte',
  travel_report: 'Reiseberichte',
  revista: 'Revista',
  church_information: 'Kircheninfos',
  scholarship_profile: 'Stipendienprofile',
  page: 'Seiten',
}
export const sections = {
  news: 'aktuelles',
  foundation_news: 'aktuelles',
  event: 'veranstaltungen',
  yearly_report: 'die-stiftung/jahresberichte',
  travel_report: 'partnerkirchen/reiseberichte',
  revista: 'revista',
  church_information: 'kirchen',
  scholarship_profile: 'profile',
  page: 'seiten',
}

export function preferredLanguage(languages, choice) {
  const codes = languages.map((lang) => lang.code)
  const exact = (value) => codes.find((code) => code.toLowerCase() === value.toLowerCase())
  if (choice && exact(choice)) return exact(choice)
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const base = tag.split('-')[0].toLowerCase()
    const found =
      exact(tag) || exact(base) || codes.find((code) => code.toLowerCase().split('-')[0] === base)
    if (found) return found
  }
  return 'de'
}

export async function releases(signal, id, language = 'de') {
  const result = []
  for (let offset = 0; ; offset += 100) {
    const res = await fetch(
      '/api/public/publications' +
        (id ? '/' + id : '') +
        '?language=' +
        encodeURIComponent(language) +
        (language === 'de' ? '' : '&fallback=de') +
        (id ? '' : '&limit=100&offset=' + offset),
      { signal },
    )
    if (res.status === 404 && id) return []
    if (!res.ok) throw Error()
    const { items } = await res.json()
    for (const item of items) {
      result.push(publicItem(item))
    }
    if (id || items.length < 100) return result
  }
}

export function newsLabel(p) {
  if (p.type) return types[p.type]
  if (/revista|stiftung/i.test(p.title)) return 'Stiftungsneuigkeiten'
  return 'Neuigkeiten'
}

export const countries = ['Costa Rica', 'El Salvador', 'Guatemala', 'Honduras', 'Nicaragua']
export const churches = ['ILCO', 'ILS', 'ILAG', 'ICLH', 'ILFE']

export function publicItem(item) {
  const d = item.details || {}
  const dateLine = item.excerpt?.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\n|$)/)
  const stamp =
    item.type === 'event' && d.start_date
      ? d.start_date
      : dateLine
        ? dateLine[3] + '-' + dateLine[2] + '-' + dateLine[1]
        : d.start_date || item.published_at
  const year =
    d.year ||
    d.release_year ||
    d.travel_start?.slice(0, 4) ||
    item.title.match(/\b(?:19|20)\d{2}\b/)?.[0]
  return {
    ...item,
    year,
    stamp,
    excerpt: item.excerpt?.slice(dateLine?.[0].length || 0),
    path:
      item.type === 'page' && managedPage(d.identifier)
        ? d.identifier
        : 'beitrag/' + item.id + '/' + item.slug,
    date: stamp
      ? new Date(stamp).toLocaleDateString('de-DE', {
          timeZone: 'Europe/Berlin',
          dateStyle: 'medium',
        })
      : '',
  }
}

export function places(item) {
  if (item.countries?.length) return item.countries
  const country = item.type === 'scholarship_profile' && item.title.match(/\(([^)]+)\)$/)?.[1]
  return country ? [country] : []
}

export function eventGroup(item) {
  const start = item.details?.start_date
  if (!start) return 'Veranstaltungen'
  if (Date.parse(item.details.end_date || start) >= Date.now()) return 'Bevorstehend und laufend'
  return new Date(start).toLocaleDateString('de-DE', { year: 'numeric', timeZone: 'Europe/Berlin' })
}

export const info = {
  'die-stiftung': 'Die Stiftung',
  stipendiatinnen: 'Stipendien',
  partnerkirchen: 'Partnerkirchen',
  spenden: 'Spenden',
  transparenz: 'Transparenz',
  'die-stiftung/gremien': 'Vorstand und Beirat',
}
export const titles = {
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

export function supplementPath(details) {
  return details.supplement_pdf_id
    ? '/media/' + details.supplement_pdf_id
    : details.supplement_page || ''
}

const normalize = (value) =>
  value
    .toLocaleLowerCase('de')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ß/g, 'ss')
    .trim()
const aliases = {
  publikationen: 'veroeffentlichungen',
  'die-stiftung/praeambel': 'die-stiftung',
  'die-stiftung/rechtsform': 'die-stiftung',
  'die-stiftung/stiftungszweck': 'die-stiftung',
  veranstaltungen: 'aktuelles?art=event',
}
export const library = {
  'die-stiftung/jahresberichte': 'yearly_report',
  'partnerkirchen/reiseberichte': 'travel_report',
  revista: 'revista',
  veroeffentlichungen: '',
}
export function legacyTarget(path, archive, live) {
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
