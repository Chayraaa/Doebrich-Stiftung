import { useState } from 'react'
import './Roles.css'
import { displayName, fullName } from './userName'

const labels = {
  'media.create': 'Medien hochladen',
  'media.read': 'Medien ansehen und herunterladen',
  'media.update': 'Medieninformationen bearbeiten',
  'media.delete': 'Medien löschen',
  'users.read': 'Benutzer anzeigen',
  'users.create': 'Benutzer erstellen',
  'users.update': 'Benutzer bearbeiten',
  'users.delete': 'Benutzer löschen',
  'users.assign_role': 'Rollen zuweisen und entfernen',
  'users.reset_password': 'Passwörter zurücksetzen',
  'roles.read': 'Rollen und Rechte anzeigen',
  'roles.create': 'Rollen erstellen',
  'roles.update': 'Rollen bearbeiten',
  'roles.delete': 'Rollen löschen',
  'roles.manage_permissions': 'Berechtigungen verwalten',
}

async function read(path) {
  const response = await fetch('/api/' + path, { cache: 'no-store' })
  if (!response.ok) throw response
  return response.json()
}

function RoleForm({ role, save, cancel }) {
  return (
    <form className="role-form" onSubmit={event => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(event.currentTarget))
      save({ name: fields.name.trim(), description: fields.description.trim() || null })
    }}>
      <label>Rollenname<input name="name" required maxLength={80} defaultValue={role?.name} /></label>
      <label>Beschreibung<input name="description" maxLength={255} defaultValue={role?.description || ''} /></label>
      <div className="actions">
        <button>{role ? 'Änderungen speichern' : 'Rolle erstellen'}</button>
        <button type="button" className="quiet" onClick={cancel}>Abbrechen</button>
      </div>
    </form>
  )
}

export default function Roles({ user, write, signedOut, setUser, children }) {
  const [page, setPage] = useState('account')
  const [data, setData] = useState({ roles: [], permissions: [], users: [] })
  const [selected, setSelected] = useState(null)
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const can = permission => !user.must_change_password && user.permissions.includes(permission)
  const members = page === 'members'
  const items = members ? data.users : data.roles
  const filtered = items.filter(item =>
    [item.name, item.username, fullName(item), item.email, item.description].some(value =>
      value?.toLowerCase().includes(query.trim().toLowerCase())))
  const active = filtered.find(item => item.id === selected) || filtered[0]
  const editable = !members && active && active.name.toLowerCase() !== 'admin' &&
    active.permissions.every(can)

  async function load(view) {
    if (view === 'members') return read('role-assignments')
    if (!can('roles.read')) return { roles: [], permissions: [] }
    const [roles, permissions] = await Promise.all([read('roles'), read('permissions')])
    return { ...roles, ...permissions }
  }

  function failed(reason, deleting = false) {
    if (reason.status === 401) return signedOut('Bitte erneut anmelden.')
    const messages = {
      400: 'Bitte Eingaben prüfen. Der Rollenname admin ist reserviert.',
      403: 'Dir fehlt die Berechtigung für diese Aktion.',
      404: 'Der Eintrag existiert nicht mehr. Öffne die Ansicht erneut.',
      409: deleting ? 'Diese Rolle ist noch zugewiesen. Entferne zuerst alle Zuordnungen.' : 'Dieser Rollenname ist bereits vergeben.',
    }
    setError(messages[reason.status] || 'Verbindung fehlgeschlagen. Bitte die Ansicht erneut öffnen.')
  }

  async function open(view) {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      if (view !== 'account') setData(await load(view))
      setPage(view)
      setMode(view === 'roles' && !can('roles.read') ? 'create' : '')
      setSelected(null)
      setQuery('')
    } catch (reason) {
      failed(reason)
    } finally {
      setBusy(false)
    }
  }

  async function change(path, method, body, success) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await write(path, body, method)
      if (!result.ok) throw result
      setMessage(success)
      setMode('')
      if (body) {
        setSelected((await result.json()).id)
        setQuery('')
      } else setSelected(active.id)
      const profile = await read('auth/me')
      setUser(profile)
      if (!members && !profile.permissions.includes('roles.read')) {
        setPage('account')
        return
      }
      setData(await load(page))
    } catch (reason) {
      failed(reason, method === 'DELETE')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (path, checked) => change(path, checked ? 'PUT' : 'DELETE', undefined,
    members ? 'Zuordnung gespeichert.' : 'Berechtigungen gespeichert.')

  return (
    <>
      <nav className="tabs" aria-label="Verwaltung">
        <button disabled={busy} aria-pressed={page === 'account'} onClick={() => open('account')}>Konto & Benutzer</button>
        {(can('roles.read') || can('roles.create')) &&
          <button disabled={busy} aria-pressed={page === 'roles'} onClick={() => open('roles')}>Rollen & Rechte</button>}
        {can('users.assign_role') &&
          <button disabled={busy} aria-pressed={members} onClick={() => open('members')}>Rollen zuweisen</button>}
      </nav>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {page === 'account' ? children : (
        <fieldset className="management" disabled={busy}>
          <div className="picker">
            <h2>{members ? 'Benutzer' : 'Rollen'}</h2>
            {!members && can('roles.create') &&
              <button onClick={() => { setMode('create'); setError(''); setMessage('') }}>+ Neue Rolle</button>}
            {(members || can('roles.read')) && <>
              <input type="search" aria-label="Suchen" placeholder={members ? 'Name oder E-Mail suchen' : 'Rollen suchen'}
                value={query} onChange={event => { setQuery(event.target.value); setMode(''); setSelected(null) }} />
              <div className="choices">
                {filtered.map(item => (
                  <button key={item.id} aria-pressed={mode !== 'create' && item.id === active?.id}
                    onClick={() => { setSelected(item.id); setMode(''); setMessage(''); setError('') }}>
                    {members ? displayName(item) : item.name}
                    <span>{members ? item.email : item.permissions.length + ' Rechte'}</span>
                  </button>
                ))}
                {!filtered.length && <p>Keine Treffer.</p>}
              </div>
            </>}
          </div>
          <section className="editor">
            {mode === 'create' ? <>
              <h2>Neue Rolle</h2>
              <p>Neue Rollen starten ohne Berechtigungen.</p>
              <RoleForm key="create" save={fields => change('roles', 'POST', fields, 'Rolle erstellt.')}
                cancel={() => can('roles.read') ? setMode('') : open('account')} />
            </> : !active ? <p>Wähle einen Eintrag aus.</p> : members ? <>
              <small>Rollenzuordnung</small>
              <h2>{displayName(active)}</h2>
              <p>{active.email}</p>
              <p>{active.protected ? 'Eigene Konten und Administratorkonten sind geschützt.' : 'Jede Änderung wird sofort gespeichert.'}</p>
              {data.roles.map(role => (
                <label key={role.id} className="check">
                  <input type="checkbox" checked={active.role_ids.includes(role.id)}
                    disabled={active.protected || !role.editable}
                    onChange={e => toggle('users/' + active.id + '/roles/' + role.id, e.target.checked)} />
                  {role.name}
                </label>
              ))}
            </> : mode === 'edit' ? <>
              <h2>Rolle bearbeiten</h2>
              <RoleForm key={active.id} role={active} save={fields => change('roles/' + active.id, 'PATCH', fields, 'Rolle gespeichert.')}
                cancel={() => setMode('')} />
            </> : <>
              <small>Rollenprofil</small>
              <h2>{active.name}</h2>
              {active.description && <p>{active.description}</p>}
              {!editable && <p>{active.name === 'admin' ? 'Geschützte Systemrolle' : 'Diese Rolle enthält Rechte, die du selbst nicht besitzt.'}</p>}
              <div className="actions">
                {editable && can('roles.update') && <button className="quiet" onClick={() => setMode('edit')}>Bearbeiten</button>}
                {editable && can('roles.delete') && <button className="danger" onClick={() => {
                  if (window.confirm('Rolle „' + active.name + '“ löschen?'))
                    change('roles/' + active.id, 'DELETE', undefined, 'Rolle gelöscht.')
                }}>Löschen</button>}
              </div>
              <h3>Berechtigungen</h3>
              {editable && can('roles.manage_permissions') && <p>Änderungen gelten sofort für alle Mitglieder.</p>}
              {data.permissions.map(permission => (
                <label key={permission} className="check">
                  <input type="checkbox" checked={active.permissions.includes(permission)}
                    disabled={!editable || !can('roles.manage_permissions') || !can(permission)}
                    onChange={e => toggle('roles/' + active.id + '/permissions/' + encodeURIComponent(permission), e.target.checked)} />
                  <span>{labels[permission] || permission}<code>{permission}</code></span>
                </label>
              ))}
            </>}
          </section>
        </fieldset>
      )}
    </>
  )
}
