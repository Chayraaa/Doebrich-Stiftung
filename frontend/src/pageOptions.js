import { useQuery } from '@tanstack/react-query'
import { managedPage, releases, titles, legacyTarget } from './website/catalog'

async function pageOptions({ signal }) {
  const [archive, live] = await Promise.all([
    fetch('/stiftungsarchiv/index.json', { signal })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({})),
    releases(signal),
  ])
  const pages = new Map()
  for (const [path, page] of Object.entries(archive)) {
    if (
      /^[\w/-]+$/.test(path) &&
      !/^(intern|test|home|posts|aktuelles|stipendiatinnen)(\/|$)/.test(path) &&
      !managedPage(path) &&
      !legacyTarget(path, archive, live)
    )
      pages.set('/de/' + path, page.title)
  }
  const fixed = {
    ...titles,
    'die-stiftung/jahresberichte': 'Jahresberichte',
    'partnerkirchen/reiseberichte': 'Reiseberichte',
    revista: 'Revista',
    veranstaltungen: 'Veranstaltungen',
  }
  for (const [key, label] of Object.entries(fixed))
    if (!managedPage(key)) pages.set('/de/' + key, label)
  for (const row of live) pages.set('/de/' + row.path, row.title)
  return [...pages].sort(
    ([a, x], [b, y]) =>
      Number(a.startsWith('/de/beitrag/')) - Number(b.startsWith('/de/beitrag/')) ||
      x.localeCompare(y, 'de'),
  )
}

export function usePages(enabled = true) {
  return useQuery({ queryKey: ['website-pages'], enabled, queryFn: pageOptions, staleTime: 60000 })
}
