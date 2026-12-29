import { useEffect, useState } from 'react'
import './App.css'
import Account from './Account'

async function write(path, data, method = 'POST') {
  const csrf = await fetch('/api/auth/csrf')
  if (!csrf.ok) throw new Error()
  const { csrf_token } = await csrf.json()
  return fetch('/api/' + path, {
    method,
    headers: { 'X-CSRF-Token': csrf_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
}

export default function App() {
  const [user, setUser] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function signedOut(message) {
    setUser(null)
    setError('')
    setNotice(message)
  }

  useEffect(() => {
    let active = true
    async function restore() {
      try {
        const response = await fetch('/api/auth/me')
        if (response.status === 401) return
        if (!response.ok) throw new Error()
        const profile = await response.json()
        if (active) setUser(profile)
      } catch {
        if (active) setError('Die Sitzung konnte nicht geprüft werden.')
      } finally {
        if (active) setBusy(false)
      }
    }
    restore()
    return () => { active = false }
  }, [])

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (user) {
        const response = await write('auth/logout')
        if (response.status !== 204 && response.status !== 401) throw new Error()
        setUser(null)
        return
      }
      const response = await write('auth/login', Object.fromEntries(new FormData(form)))
      if (response.status === 401) setError('Benutzername oder Passwort ist falsch.')
      else if (response.status === 429) setError('Zu viele Versuche. Bitte später erneut anmelden.')
      else if (!response.ok) throw new Error()
      else setUser((await response.json()).user)
    } catch {
      setError('Die Anfrage ist fehlgeschlagen. Bitte erneut versuchen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main>
      <header><span aria-hidden="true">D</span> Doebrich-Stiftung</header>
      <form onSubmit={submit} key={user?.id ?? 'login'}>
        <small>Verwaltung</small>
        <h1>{user ? 'Angemeldet' : 'Anmelden'}</h1>
        {user ? (
          <p>{user.username} · ID {user.id} · {user.roles.join(', ') || 'Keine Rolle'}</p>
        ) : (
          <>
            <label>Benutzername
              <input name="username" autoComplete="username" required maxLength={255} />
            </label>
            <label>Passwort
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Bitte warten …' : user ? 'Abmelden' : 'Anmelden'}</button>
      </form>
      {user && <Account user={user} write={write} signedOut={signedOut} />}
    </main>
  )
}
