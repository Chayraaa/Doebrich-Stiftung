import { t, types, name } from './core'

export const split = (value) => (value ? value.split(',').filter(Boolean) : [])
export const sizes = [10, 25, 50, 100]
export const defaultSort = '-updated_at'
export function labels() {
  return {
    title: t('Titel', 'Title'),
    type: t('Typ', 'Type'),
    status: 'Status',
    languages: t('Sprachen', 'Languages'),
    created_at: t('Erstellt', 'Created'),
    author: t('Erstellt von', 'Created by'),
    updated_at: t('Geändert', 'Updated'),
    editor: t('Zuletzt geändert von', 'Last edited by'),
    published_at: t('Veröffentlicht', 'Published'),
    path: t('Interner Pfad', 'Internal path'),
  }
}

export function filterFields({ kind, readable, langs, user, options, users }, f) {
  const col = labels()
  const selected = kind ? [kind] : split(f.kinds)
  const type = selected.length === 1 ? selected[0] : ''
  const people = [
    [String(user.id), t('Von mir', 'By me')],
    ...users.filter((u) => u.id !== user.id).map((u) => [String(u.id), name(u)]),
  ]
  const choices = (key) => (options[key] || []).map((r) => [String(r.id), r.name])
  const fields = []
  const group = (title) => fields.push({ title })
  const multi = (key, label, items) => fields.push({ key, label, items, multi: true })
  const choice = (key, label, items) => fields.push({ key, label, items })
  const input = (key, label, format = 'text') => fields.push({ key, label, format })
  if (!kind && readable.length > 1)
    multi(
      'kinds',
      col.type,
      readable.map((k) => [k, types[k]]),
    )
  group(t('Übersetzungen', 'Translations'))
  multi(
    'languages',
    col.languages,
    langs.map((l) => [l.code, l.native_name]),
  )
  choice('translation', t('Sprachversion', 'Translation status'), [
    ['missing', t('Fehlt', 'Missing')],
    ['unpublished', t('Unveröffentlicht', 'Unpublished')],
  ])
  group(t('Inhaltsqualität', 'Content quality'))
  multi('quality', t('Merkmale', 'Attributes'), [
    ...(!type || ['event', 'news', 'foundation_news'].includes(type)
      ? [['no_cover', t('Ohne Vorschaubild', 'No cover image')]]
      : []),
    ['changes', t('Unveröffentlichte Änderungen', 'Unpublished changes')],
    ['missing', t('Unvollständige Übersetzungen', 'Missing translations')],
  ])
  if (type && type !== 'foundation_news') group(types[type])
  if (['news', 'travel_report', 'church_information', 'scholarship_profile'].includes(type))
    multi('countries', t('Länder', 'Countries'), choices('countries'))
  if (['church_information', 'scholarship_profile'].includes(type))
    multi('churches', t('Partnerkirchen', 'Partner churches'), choices('churches'))
  if (['yearly_report', 'revista', 'event'].includes(type))
    input(
      'years',
      type === 'yearly_report'
        ? t('Berichtsjahr', 'Report year')
        : type === 'revista'
          ? t('Erscheinungsjahr', 'Release year')
          : t('Jahr', 'Year'),
      'years',
    )
  if (type === 'event') {
    input('location', t('Ort', 'Location'))
    choice('event_time', t('Veranstaltungen', 'Events'), [
      ['past', t('Vergangen', 'Past')],
      ['upcoming', t('Laufend oder bevorstehend', 'Ongoing or upcoming')],
    ])
  }
  if (type === 'revista') input('issues', t('Ausgabennummer', 'Issue number'), 'numbers')
  if (type === 'page') {
    choice('hierarchy', t('Zuordnung', 'Hierarchy'), [
      ['roots', t('Eigenständige Seiten', 'Standalone pages')],
      ['children', t('Unterseiten', 'Subpages')],
    ])
    input('path', t('Pfad enthält', 'Path contains'))
    input('section', t('Pfadbereich', 'Path section'))
  }
  if (['travel_report', 'scholarship_profile'].includes(type)) {
    group(
      type === 'travel_report'
        ? t('Reisezeitraum', 'Trip dates')
        : t('Förderzeitraum', 'Funding period'),
    )
    input('period_from', t('Von', 'From'), 'date')
    input('period_to', t('Bis', 'To'), 'date')
  }
  group(t('Verantwortlichkeit', 'Responsibility'))
  multi('authors', col.author, people)
  multi('editor_ids', col.editor, people)
  group(t('Zeitraum', 'Date range'))
  choice('date_field', t('Datumsfeld', 'Date field'), [
    ['created_at', col.created_at],
    ['published_at', col.published_at],
  ])
  choice('range', t('Zeitraum', 'Date range'), [
    ['1', t('Heute', 'Today')],
    ['7', t('Letzte 7 Tage', 'Last 7 days')],
    ['30', t('Letzte 30 Tage', 'Last 30 days')],
    ['custom', t('Benutzerdefiniert', 'Custom')],
  ])
  if (f.range === 'custom') {
    input('from', t('Von', 'From'), 'date')
    input('to', t('Bis', 'To'), 'date')
  }
  return fields
}

export function cleanFilters(ctx, values) {
  const result = {}
  for (const { key, items, multi, format } of filterFields(ctx, values)) {
    let v = values[key]?.trim()
    if (!key || !v) continue
    if (items) {
      const allowed = items.map(([id]) => id)
      v = multi
        ? [...new Set(split(v).filter((id) => allowed.includes(id)))].join(',')
        : allowed.includes(v)
          ? v
          : ''
    }
    if (
      format === 'date' &&
      (!/^\d{4}-\d\d-\d\d$/.test(v) || !Number.isFinite(Date.parse(v)) || v.startsWith('0000'))
    )
      continue
    if (format === 'years' || format === 'numbers')
      v = split(v)
        .map((n) => n.trim())
        .filter((n) => /^\d+$/.test(n) && +n > 0 && +n <= (format === 'years' ? 9999 : 2147483647))
        .join(',')
    if (v) result[key] = v
  }
  return result
}

export function catalogQuery(
  { kind, langs, readable },
  filters,
  { search, status, sort, page, size },
) {
  const { range, from, to, kinds, ...args } = filters
  const query = new URLSearchParams({
    ...args,
    limit: size,
    offset: page * size,
    sort,
  })
  if (!search.trim() && !status && Object.keys(filters).every((key) => key === 'kinds'))
    query.set('hierarchy', 'tree')
  if (kind) query.set('type', kind)
  if (kinds || sort.replace('-', '') === 'type') {
    const selection = kinds ? split(kinds) : readable
    query.set(
      'kinds',
      selection.sort((a, b) => types[a].localeCompare(types[b], t('de', 'en'))).join(','),
    )
  }
  if (search.trim()) query.set('search', search.trim())
  if (status) query.set('status', status)
  if (sort.replace('-', '') === 'title')
    query.set('preferred', langs.find((l) => l.is_default)?.code || 'de')
  if (range === 'custom') {
    if (from) query.set('since', new Date(from + 'T00:00:00').toISOString())
    if (to) {
      const d = new Date(to + 'T00:00:00')
      d.setDate(d.getDate() + 1)
      query.set('until', d.toISOString())
    }
  } else if (range) {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() + 1)
    query.set('until', d.toISOString())
    d.setDate(d.getDate() - Number(range))
    query.set('since', d.toISOString())
  }
  return 'publications?' + query
}
