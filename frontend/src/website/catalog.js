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
