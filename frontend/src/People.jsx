import { confirmChanges } from './dependencies'
import { AnimatePresence } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import { useAsk } from './dialogs'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { Pencil, Plus, KeyRound, Trash2, UsersRound } from 'lucide-react'
import { api, can, form, groups, name, t, useData, useTask } from './core'
import { Dialog, ErrorText, Field, Load, SearchBox, Submit } from './ui'
export function Account({ user, out }) {
  const { busy, error, run } = useTask()
  const p = user.password_policy
  return (
    <>
      <h1>{t('Mein Konto', 'My account')}</h1>
      <section className="panel">
        <h2>{name(user)}</h2>
        <p>
          @{user.username} · {user.roles.join(', ') || t('Keine Rollen', 'No roles')}
        </p>
      </section>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          const { confirm, ...body } = form(e)
          run(async () => {
            if (confirm !== body.new_password)
              throw Error(t('Passwörter stimmen nicht überein.', 'Passwords do not match.'))
            await api('users/me/password', 'PATCH', body)
            out(t('Passwort geändert. Bitte erneut anmelden.', 'Password changed. Sign in again.'))
          })
        }}
      >
        <h2>{t('Passwort ändern', 'Change password')}</h2>
        {user.must_change_password && (
          <strong>
            {t(
              'Bitte zuerst das Initialpasswort ändern.',
              'Please change your temporary password first.',
            )}
          </strong>
        )}
        <Field
          type="password"
          name="current_password"
          autoComplete="current-password"
          label={t('Aktuelles Passwort', 'Current password')}
        />
        <Field
          type="password"
          name="new_password"
          autoComplete="new-password"
          minLength={p.min_length}
          maxLength={p.max_length}
          label={t('Neues Passwort', 'New password')}
        />
        <small>
          {[
            p.min_length + '–' + p.max_length + t(' Zeichen', ' characters'),
            p.require_uppercase && t('Großbuchstabe', 'uppercase'),
            p.require_lowercase && t('Kleinbuchstabe', 'lowercase'),
            p.require_digit && t('Ziffer', 'digit'),
            p.require_special && t('Sonderzeichen', 'special character'),
          ]
            .filter(Boolean)
            .join(', ')}
        </small>
        <Field
          type="password"
          name="confirm"
          autoComplete="new-password"
          label={t('Passwort wiederholen', 'Repeat password')}
        />
        <ErrorText error={error} />
        <Submit busy={busy}>{t('Passwort ändern', 'Change password')}</Submit>
      </form>
    </>
  )
}
export function UsersPage({ user, setUser }) {
  const ask = useAsk(),
    navigate = useNavigate()
  const assign = can(user, 'users.assign_role'),
    source = useData(assign ? 'role-assignments' : user.can_list_users ? 'users' : null)
  const [query, search] = useState(''),
    [modal, show] = useState(null)
  const { run, error, busy, clear } = useTask()
  const add = t('Benutzer anlegen', 'Create user'),
    edit = t('Benutzer bearbeiten', 'Edit user'),
    remove = t('Benutzer löschen', 'Delete user'),
    reset = t('Passwort zurücksetzen', 'Reset password')
  const profile = modal?.profile
  async function editProfile(u) {
    const data = can(user, 'users.read') ? await api('users/' + u.id) : u
    show({ profile: data })
  }
  async function saveProfile(data) {
    const changes = Object.fromEntries(
      Object.entries(data).filter(([key, value]) => value !== profile[key]),
    )
    if (Object.keys(changes).length) {
      const saved = await api('users/' + profile.id, 'PATCH', changes)
      if (saved.id === user.id) setUser((previous) => ({ ...previous, ...saved }))
      source.refresh()
    }
    show(null)
  }
  async function deleteProfile(u) {
    const confirmed = await ask(
      name(u) +
        ' · @' +
        u.username +
        ' · ' +
        u.email +
        '\n\n' +
        t(
          'Das Konto wird dauerhaft entfernt und alle Sitzungen werden beendet. Beiträge und Protokolle bleiben erhalten.',
          'This permanently removes the account and ends all sessions. Publications and audit records are retained.',
        ),
      { title: remove, ok: remove },
    )
    if (!confirmed) return
    await api('users/' + u.id, 'DELETE')
    source.refresh()
  }
  function close() {
    if (!busy) {
      show(null)
      clear()
    }
  }
  async function issue(path, data) {
    const result = await api(path, 'POST', data)
    show(result)
    source.refresh()
  }
  return (
    <>
      <header>
        <h1>{groups.users}</h1>
        {can(user, 'users.create') && (
          <Button size="lg" onClick={() => show('create')}>
            <Plus />
            {add}
          </Button>
        )}
      </header>
      {user.can_list_users && (
        <>
          <SearchBox value={query} onChange={search} />
          <Load source={source}>
            {source.data?.users
              .filter((u) =>
                (name(u) + ' ' + u.email + ' ' + u.username)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((u) => (
                <div key={u.id} className="entry">
                  <div>
                    <strong>{name(u)}</strong>
                    <small>
                      @{u.username} · {u.email}
                    </small>
                  </div>
                  <div className="row">
                    {can(user, 'users.update') && (!u.protected || u.id === user.id) && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        title={edit}
                        aria-label={edit + ' · ' + name(u)}
                        onClick={() => run(() => editProfile(u))}
                      >
                        <Pencil />
                      </Button>
                    )}
                    {assign && (
                      <Button variant="outline" onClick={() => show(u)}>
                        <UsersRound />
                        {groups.roles}
                      </Button>
                    )}
                    {can(user, 'users.reset_password') && !u.protected && u.id !== user.id && (
                      <Button
                        variant="outline"
                        title={reset}
                        onClick={async () => {
                          if (
                            await ask(
                              name(u) +
                                ' · @' +
                                u.username +
                                '. ' +
                                t(
                                  'Alle Sitzungen werden beendet und ein neues Initialpasswort wird erstellt.',
                                  'All sessions will end and a new temporary password will be issued.',
                                ),
                              { title: reset, ok: reset },
                            )
                          )
                            run(() => issue('users/' + u.id + '/reset-password'))
                        }}
                        disabled={busy}
                      >
                        <KeyRound />
                      </Button>
                    )}
                    {can(user, 'users.delete') && u.id !== user.id && !u.protected && (
                      <Button
                        variant="outline"
                        disabled={busy}
                        title={remove}
                        aria-label={remove + ' · ' + name(u)}
                        onClick={() => run(() => deleteProfile(u))}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
          </Load>
        </>
      )}
      {!modal && <ErrorText error={error} />}
      <AnimatePresence>
        {modal && (
          <Dialog
            close={close}
            title={
              modal === 'create'
                ? add
                : profile
                  ? edit
                  : modal.initial_password
                    ? t('Initialpasswort', 'Temporary password')
                    : name(modal)
            }
          >
            {modal === 'create' || profile ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const data = form(e)
                  run(() => (profile ? saveProfile(data) : issue('users', data)))
                }}
              >
                {Object.entries({
                  first_name: t('Vorname', 'First name'),
                  last_name: t('Nachname', 'Last name'),
                  username: t('Benutzername', 'Username'),
                  email: t('E-Mail', 'Email'),
                }).map(([k, v]) => (
                  <Field
                    key={k}
                    name={k}
                    defaultValue={profile?.[k] ?? ''}
                    disabled={profile?.identity_locked && ['username', 'email'].includes(k)}
                    pattern={k === 'username' ? '[a-zA-Z0-9._\\-]+' : undefined}
                    maxLength={255}
                    type={k === 'email' ? 'email' : 'text'}
                    label={v}
                  />
                ))}
                {profile?.identity_locked && (
                  <small>
                    {t(
                      'Benutzername und E-Mail sind in der Serverkonfiguration festgelegt.',
                      'Username and email are set in the server configuration.',
                    )}
                  </small>
                )}
                <Submit busy={busy}>{profile ? t('Speichern', 'Save') : add}</Submit>
              </form>
            ) : modal.initial_password ? (
              <>
                <p>
                  {name(modal)} ·{' '}
                  {t('Nur einmal sichtbar. Gültigkeit in Stunden', 'Shown once. Validity in hours')}
                  : {modal.initial_password_ttl_hours}
                </p>
                <input readOnly value={modal.initial_password} onFocus={(e) => e.target.select()} />
                <Button
                  variant="outline"
                  onClick={() => run(() => navigator.clipboard.writeText(modal.initial_password))}
                >
                  {t('Kopieren', 'Copy')}
                </Button>
              </>
            ) : (
              <>
                {can(user, 'roles.read') && (
                  <div className="row">
                    <Button variant="outline" onClick={() => navigate('/roles')}>
                      {t('Rollen verwalten', 'Manage roles')}
                    </Button>
                    {can(user, 'roles.create') && (
                      <Button onClick={() => navigate('/roles/new')}>
                        {t('Neue Rolle', 'New role')}
                      </Button>
                    )}
                  </div>
                )}
                {source.data.roles.map((r) => {
                  const active = source.data.users
                    .find((u) => u.id === modal.id)
                    ?.role_ids.includes(r.id)
                  return (
                    <div className="flex items-center justify-between" key={r.id}>
                      <label className="check">
                        <input
                          disabled={!r.editable || modal.protected || busy}
                          type="checkbox"
                          checked={!!active}
                          onChange={() =>
                            run(async () => {
                              const grant = r.missing_permissions || []
                              if (
                                !active &&
                                grant.length &&
                                !(await confirmChanges(ask, user, grant, { role: r.name }))
                              )
                                return
                              await api(
                                'users/' + modal.id + '/roles/' + r.id,
                                active ? 'DELETE' : 'PUT',
                                active ? undefined : { grant },
                              )
                              source.refresh()
                            })
                          }
                        />
                        {r.name}
                      </label>
                      {can(user, 'roles.read') &&
                        can(user, 'roles.manage_permissions') &&
                        r.editable && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => navigate('/roles/' + r.id)}
                          >
                            {t('Berechtigungen', 'Permissions')}
                          </Button>
                        )}
                    </div>
                  )
                })}
              </>
            )}
            <ErrorText error={error} />
          </Dialog>
        )}
      </AnimatePresence>
    </>
  )
}
