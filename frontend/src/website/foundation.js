import { createContext, useContext } from 'react'
export const FoundationContext = createContext(null)
export function useFoundation() {
  return useContext(FoundationContext) || { reports: [], mandates: [], foundation: null }
}

export function legalNodes(path, body, info) {
  if (!['datenschutz', 'datenschutz/impressum'].includes(path)) return body
  const privacy = path === 'datenschutz'
  const nodes = [...body]
  const contact = info
    ? [
        info.street,
        ['br'],
        info.postcode + ' ' + info.city,
        ['br'],
        'Telefon: ' + info.phone,
        ['br'],
        ['a', 'mailto:' + info.email, [info.email]],
      ]
    : []
  const address = info
    ? [
        'p',
        [
          ['strong', [info.name]],
          ['br'],
          info.legal_form,
          ['br'],
          info.contact,
          ['br'],
          ...contact,
          ['br'],
          'www.doebrich-stiftung.de',
          ...(privacy ? [] : [['br'], '© ' + info.short_name]),
        ],
      ]
    : null
  const editor =
    info && !privacy
      ? [
          'p',
          [
            'Inhaltlich verantwortlich gemäß § 18 MStV: ' + info.editorial_contact,
            ['br'],
            ...contact,
          ],
        ]
      : null
  nodes.splice(privacy ? 2 : 0, 2, ...[address, editor].filter(Boolean))
  return nodes
}
