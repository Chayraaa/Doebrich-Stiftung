import { api, name, t } from './core'

export const contentUrl = (item) => '/api/explorer/' + item.id + '/content'
export const allows = (item, action) => !!item?.permissions.includes(action)

export async function fetchAccess(item) {
  const [acl, users, roles] = await Promise.all([
    api('explorer/' + item.id + '/access'),
    api('users'),
    api('roles'),
  ])
  return {
    acl,
    principals: [
      ...roles.roles
        .filter((r) => !r.is_system)
        .map((r) => ['r' + r.id, t('Rolle', 'Role') + ' · ' + r.name]),
      ...users.users.map((u) => ['u' + u.id, name(u) + ' · @' + u.username]),
    ],
  }
}

export async function sendFile(id, file, onProgress) {
  const token = (await api('auth/csrf')).csrf_token
  const data = new FormData()
  data.append('file', file)
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('POST', '/api/explorer/' + id + '/upload')
    req.setRequestHeader('X-CSRF-Token', token)
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded * 100) / e.total))
    }
    req.onerror = () => reject(Error(t('Übertragung fehlgeschlagen', 'Transfer failed')))
    req.onload = () => {
      if (req.status === 201) return resolve()
      if (req.status === 401) window.dispatchEvent(new Event('expired'))
      const message = {
        403: t('Keine Berechtigung', 'Access denied'),
        409: t('Name bereits vergeben', 'Name already in use'),
        413: t('Datei zu groß', 'File too large'),
        415: t('Dateiformat nicht unterstützt', 'Unsupported file type'),
      }[req.status]
      reject(Error(file.name + ' · ' + (message || t('Upload fehlgeschlagen', 'Upload failed'))))
    }
    req.send(data)
  })
}
