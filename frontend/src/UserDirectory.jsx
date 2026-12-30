import { useEffect, useState } from 'react'
import { displayName } from './userName'

export default function UserDirectory({ currentId, refreshId, busy, error, reset }) {
  const [accounts, setAccounts] = useState(null)
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open || refreshId) return
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/users', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setAccounts(data.users)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    load()
    return () => controller.abort()
  }, [open, refreshId])

  const matches = accounts?.filter(account =>
    [account.id, displayName(account), account.email].some(value =>
      String(value).toLowerCase().includes(query.trim().toLowerCase())))

  return (
    <details className="directory" onToggle={event => {
      setOpen(event.currentTarget.open)
      setAccounts(null)
      setFailed(false)
    }}>
      <summary>Benutzerliste</summary>
      <section>
        <label>Suche nach Name, E-Mail oder ID
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        {failed ? <p role="alert">Benutzerliste nicht verfügbar.</p> : !matches && <p>Laden …</p>}
        {error && <p role="alert">{error}</p>}
        {matches?.length === 0 && <p>Keine passenden Konten.</p>}
        {matches?.map(account => {
          const { id, email } = account
          return (
          <article key={id}>
            <strong>{displayName(account)}</strong> · ID {id}
            <div>{email}</div>
            {reset && currentId !== id &&
              <form onSubmit={reset} data-account={email}>
                <input type="hidden" name="id" value={id} />
                <button disabled={busy}>Passwort zurücksetzen</button>
              </form>}
          </article>
          )
        })}
      </section>
    </details>
  )
}
