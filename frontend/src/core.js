import { useSuspenseQuery } from '@tanstack/react-query'
import { createContext, useDeferredValue } from 'react'
import { useEffect, useState, useRef } from 'react'
export let language =
  localStorage.getItem('language') === 'en'
    ? 'en'
    : localStorage.getItem('language') === 'de'
      ? 'de'
      : navigator.language.toLowerCase().startsWith('de')
        ? 'de'
        : 'en'
export const LocaleContext = createContext(language)
export const t = (g, e) => (language === 'de' ? g : e)
export let types, groups, actions, statuses, failed
export function setLanguage(next) {
  language = next
  updateLabels()
  localStorage.setItem('language', next)
}
function updateLabels() {
  document.documentElement.lang = t('de', 'en')
  document.title = t('Verwaltung', 'Administration') + ' · Döbrich-Stiftung'
  types = {
    news: t('Neuigkeiten', 'News'),
    foundation_news: t('Stiftungsneuigkeiten', 'Foundation news'),
    travel_report: t('Reiseberichte', 'Travel reports'),
    yearly_report: t('Jahresberichte', 'Annual reports'),
    event: t('Veranstaltungen', 'Events'),
    revista: 'Revista',
    page: t('Seiten', 'Pages'),
    church_information: t('Kircheninfos', 'Church information'),
    scholarship_profile: t('Stipendienprofile', 'Scholarship profiles'),
  }
  groups = {
    donations: t('Spenden', 'Donations'),
    funding: t('Stipendienvergabe', 'Scholarship rules'),
    site_settings: t('Website-Angaben', 'Website details'),

    foundation: t('Stiftungsdaten', 'Foundation details'),
    mandates: t('Gremien', 'Governing bodies'),
    transparency: t('Transparenzberichte', 'Transparency reports'),
    ...types,
    churches: t('Kirchen', 'Churches'),
    scholarship_recipients: t('Stipendiaten', 'Scholarship recipients'),
    countries: t('Länder', 'Countries'),
    languages: t('Sprachen', 'Languages'),
    roles: t('Rollen', 'Roles'),
    users: t('Benutzer', 'Users'),
    media: t('Medien', 'Media'),
    explorer: t('Dateien', 'Files'),
    audit: t('Aktivitätsprotokoll', 'Audit log'),
  }
  actions = {
    create: t('Erstellen', 'Create'),
    read: t('Lesen', 'Read'),
    update: t('Bearbeiten', 'Edit'),
    delete: t('Löschen', 'Delete'),
    publish: t('Veröffentlichen', 'Publish'),
    assign_role: t('Rollen zuweisen', 'Assign roles'),
    manage_permissions: t('Rechte verwalten', 'Manage permissions'),
    full_access: t('Vollzugriff auf alle Ordner', 'Full access to all folders'),
    upload: t('Hochladen', 'Upload'),
    download: t('Öffnen und herunterladen', 'Open and download'),
    create_folder: t('Ordner erstellen', 'Create folder'),
    move: t('Verschieben', 'Move'),
    copy: t('Kopieren', 'Copy'),
    overwrite: t('Datei ersetzen', 'Replace file'),
    rename: t('Umbenennen', 'Rename'),
    restore: t('Wiederherstellen', 'Restore'),
    purge: t('Endgültig löschen', 'Delete permanently'),
    reset_password: t('Passwort zurücksetzen', 'Reset password'),
  }
  statuses = {
    draft: t('Entwurf', 'Draft'),
    published: t('Veröffentlicht', 'Published'),
    archived: t('Archiviert', 'Archived'),
  }
  failed = t('Anfrage fehlgeschlagen. Bitte erneut versuchen.', 'Request failed. Please try again.')
}
updateLabels()
export const date = (value) =>
  new Date(value).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
export const name = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ') || u.username
export const form = (e) => Object.fromEntries(new FormData(e.currentTarget))
export const can = (user, p) => !user.must_change_password && user.permissions.includes(p)
export async function api(path, method = 'GET', data) {
  const headers = {}
  if (method !== 'GET') headers['X-CSRF-Token'] = (await api('auth/csrf')).csrf_token
  const multipart = data instanceof FormData
  if (data !== undefined && !multipart) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/' + path, {
    method,
    headers,
    body: multipart ? data : JSON.stringify(data),
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && !['auth/login', 'auth/me'].includes(path))
      window.dispatchEvent(new Event('expired'))
    const errors = {
      400: t('Bitte Eingaben prüfen.', 'Please check the input.'),
      401: t('Benutzername oder Passwort falsch.', 'Incorrect username or password.'),
      403: t('Keine Berechtigung.', 'Access denied.'),
      404: t('Eintrag nicht gefunden.', 'Entry not found.'),
      409: t(
        'Konflikt. Der Eintrag existiert bereits oder wird noch verwendet.',
        'Conflict. Entry already exists or is in use.',
      ),
      429: t(
        'Zu viele Versuche. Bitte später erneut versuchen.',
        'Too many attempts. Try again later.',
      ),
    }
    const messages = {
      invalid_iban: t(
        'Bitte die IBAN und ihre Prüfziffer kontrollieren.',
        'Check the IBAN and its checksum.',
      ),
      invalid_bic: t(
        'Der BIC muss 8 oder 11 Zeichen haben.',
        'Enter a valid 8 or 11 character BIC.',
      ),
      invalid_url: t(
        'Bitte die HTTPS-Adresse des jeweiligen Spendenportals verwenden.',
        'Use the corresponding donation portal HTTPS address.',
      ),
      invalid_path: t(
        'Bitte eine gültige Seite oder ein PDF auswählen.',
        'Choose a valid page or PDF.',
      ),
      invalid_issue: t('Ausgabe doppelt vergeben.', 'Duplicate issue.'),
      invalid_pdf: t('Bitte ein vorhandenes PDF auswählen.', 'Choose an existing PDF.'),
      name_taken: t(
        'Dieser Name ist im Zielordner bereits vergeben.',
        'Name already in use in this folder.',
      ),
      acl_changed: t(
        'Freigaben wurden geändert. Bitte erneut öffnen.',
        'Access changed. Please reopen.',
      ),
      file_extension: t(
        'Die Dateiendung muss gleich bleiben.',
        'Keep the original file extension.',
      ),
      invalid_destination: t('Ungültiger Zielordner.', 'Invalid destination folder.'),
      invalid_name: t('Ungültiger Name.', 'Invalid name.'),
      too_deep: t('Maximale Ordnertiefe erreicht.', 'Folder depth limit reached.'),
      'Username or email already exists': t(
        'Benutzername oder E-Mail ist bereits vergeben.',
        'Username or email is already in use.',
      ),
      invalid_scholarship_period: t(
        'Das Förderende darf nicht vor dem Förderbeginn liegen.',
        'The end date must not precede the start date.',
      ),
      order_changed: t(
        'Die Sprachliste hat sich geändert. Bitte erneut sortieren.',
        'The language list changed. Please reorder it again.',
      ),
      default_language: t(
        'Bitte zuerst eine andere aktive Standardsprache festlegen.',
        'Choose a different active default language first.',
      ),
      record_in_use: t(
        'Dieser Eintrag wird noch verwendet und kann nicht gelöscht werden.',
        'This record is still in use and cannot be deleted.',
      ),
      duplicate_code: t('Dieser Code ist bereits vergeben.', 'This code is already in use.'),
      version_conflict: t(
        'Inzwischen geändert. Bitte vor dem Neuladen den eigenen Text sichern.',
        'Changed elsewhere. Copy your text before reloading.',
      ),
      'Invalid current password': t('Aktuelles Passwort falsch.', 'Incorrect current password.'),
      'Password policy violation': t(
        'Passwortanforderungen nicht erfüllt.',
        'Password requirements not met.',
      ),
      'Password unchanged': t('Bitte ein anderes Passwort wählen.', 'Choose a different password.'),
    }
    throw Object.assign(new Error(messages[result?.error] || errors[response.status] || failed), {
      status: response.status,
    })
  }
  return result
}
// Defer only list filters. Editor documents must always match their route.
export function useData(path, delay = 0) {
  const [filter, setFilter] = useState(path)
  useEffect(() => {
    if (!delay || filter === path) return
    const id = setTimeout(() => setFilter(path), delay)
    return () => clearTimeout(id)
  }, [filter, path, delay])
  const deferred = useDeferredValue(filter)
  const key = delay ? deferred : path
  const { data, refetch } = useSuspenseQuery({
    queryKey: [key],
    queryFn: async () => {
      if (!key) return {}
      try {
        return { data: await api(key) }
      } catch (e) {
        return { error: e.message || failed }
      }
    },
    initialData: key ? undefined : {},
    staleTime: Infinity,
  })
  return { ...data, refresh: refetch }
}
export function useTask() {
  const lock = useRef(false),
    [busy, setBusy] = useState(false),
    [error, set] = useState('')
  async function run(fn) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    set('')
    try {
      await fn()
    } catch (e) {
      set(e.message || failed)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, error, run, clear: () => set('') }
}
