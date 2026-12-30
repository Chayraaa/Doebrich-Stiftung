import { useEffect, useRef, useState } from 'react'
import UserDirectory from './UserDirectory'
import { displayName } from './userName'

function InitialPassword({ account, close }) {
  const dialog = useRef(null)
  const [message, setMessage] = useState('Kopieren')
  useEffect(() => {
    dialog.current.showModal()
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(account.initial_password)
      setMessage('Kopiert')
    } catch {
      setMessage('Bitte manuell kopieren')
    }
  }

  return (
    <dialog ref={dialog} onClose={close} aria-labelledby="issued">
      <h2 id="issued">Initialpasswort</h2>
      <p>{displayName(account)} · ID {account.id}</p>
      <p>Nur jetzt sichtbar und {account.initial_password_ttl_hours} {account.initial_password_ttl_hours === 1 ? 'Stunde' : 'Stunden'} gültig.
        Gib das Passwort über einen sicheren Kanal weiter.</p>
      <input aria-label="Initialpasswort" readOnly value={account.initial_password}
        onFocus={event => event.target.select()} />
      <button onClick={copy}>{message}</button>
      <button onClick={close}>Schließen</button>
    </dialog>
  )
}

export default function Account({ user, write, signedOut }) {
  const policy = user.password_policy
  const requirements = [
    policy.require_uppercase && 'Großbuchstabe',
    policy.require_lowercase && 'Kleinbuchstabe',
    policy.require_digit && 'Ziffer',
    policy.require_special && 'Sonderzeichen',
  ].filter(Boolean)
  const [issued, setIssued] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState({})
  const allowed = permission => !user.must_change_password && user.permissions.includes(permission)

  function submit(action) {
    return async event => {
      event.preventDefault()
      const form = event.currentTarget
      const data = Object.fromEntries(new FormData(form))
      const change = action === 'change'
      const reset = action === 'reset'
      if (change && data.confirm !== data.new_password) {
        setError({ change: 'Die neuen Passwörter stimmen nicht überein.' })
        return
      }
      delete data.confirm
      if (reset && !window.confirm('Passwort für ' + form.dataset.account + ' zurücksetzen und alle Sitzungen beenden?')) return
      setBusy(true)
      setError({})
      try {
        const response = change
          ? await write('users/me/password', data, 'PATCH')
          : reset ? await write('users/' + data.id + '/reset-password') : await write('users', data)
        if (response.status === 401) return signedOut('Bitte erneut anmelden.')
        if (response.status === 204) return signedOut('Passwort geändert. Bitte erneut anmelden.')
        if (response.ok) {
          setIssued(await response.json())
          form.reset()
          return
        }
        const messages = {
          400: change ? 'Wähle ein anderes Passwort, das alle Vorgaben erfüllt.' : 'Bitte Eingaben prüfen.',
          403: change ? 'Aktuelles Passwort ist falsch.' : 'Diese Aktion ist nicht erlaubt.',
          404: 'Keine passende Benutzer-ID gefunden.',
          409: 'Benutzername oder E-Mail bereits vergeben.',
          429: 'Zu viele Versuche. Bitte später erneut versuchen.',
        }
        setError({ [action]: messages[response.status] || 'Aktion fehlgeschlagen.' })
      } catch {
        setError({ [action]: 'Keine Bestätigung erhalten. Bitte Verbindung prüfen.' })
      } finally {
        setBusy(false)
      }
    }
  }

  return (
    <>
      {user.must_change_password && <p>Ändere zuerst dein Initialpasswort, um fortzufahren.</p>}
      <details open={user.must_change_password}>
        <summary>Eigenes Passwort ändern</summary>
        <form onSubmit={submit('change')}>
          <label>Aktuelles Passwort<input type="password" name="current_password" autoComplete="current-password" required /></label>
          <label>Neues Passwort<input type="password" name="new_password" autoComplete="new-password" aria-describedby="rules" required /></label>
          <p id="rules">{policy.min_length} bis {policy.max_length} Zeichen.
            {requirements.length > 0 && ' Jeweils mindestens einmal enthalten: ' + requirements.join(', ') + '.'}
          </p>
          <label>Neues Passwort wiederholen<input type="password" name="confirm" autoComplete="new-password" required /></label>
          <p>Der Wechsel beendet alle deine Sitzungen.</p>
          {error.change && <p role="alert">{error.change}</p>}
          <button disabled={busy}>Passwort ändern</button>
        </form>
      </details>
      {allowed('users.create') && <details>
        <summary>Benutzer erstellen</summary>
        <form onSubmit={submit('create')}>
          <label>Vorname<input name="first_name" required maxLength={255} pattern=".*\S.*" /></label>
          <label>Nachname<input name="last_name" required maxLength={255} pattern=".*\S.*" /></label>
          <label>Benutzername<input name="username" required maxLength={255} pattern="[a-zA-Z0-9._\-]+" title="Buchstaben A–Z, Zahlen, Punkt, Unterstrich oder Bindestrich" /></label>
          <label>E-Mail<input type="email" name="email" required maxLength={255} /></label>
          {error.create && <p role="alert">{error.create}</p>}
          <button disabled={busy}>Konto erstellen</button>
        </form>
      </details>}
      {user.can_list_users && <UserDirectory
        currentId={user.id} refreshId={issued?.id} busy={busy} error={error.reset}
        reset={allowed('users.reset_password') ? submit('reset') : null}
      />}
      {issued && <InitialPassword account={issued} close={() => setIssued(null)} />}
    </>
  )
}
