import { permissionName } from './dependencies'
import { useState } from 'react'
import { actions, date, groups, t, useData } from './core'
import { Load, Pager, SearchBox } from './ui'
export default function Audit() {
  const events = {
    'user.created': t('Konto angelegt', 'Account created'),
    'user.password_reset': t('Passwort zurückgesetzt', 'Password reset'),
    'user.password_changed': t('Passwort geändert', 'Password changed'),
    'role.created': t('Rolle erstellt', 'Role created'),
    'role.updated': t('Rolle geändert', 'Role updated'),
    'role.deleted': t('Rolle gelöscht', 'Role deleted'),
    'role.assigned': t('Rolle zugewiesen', 'Role assigned'),
    'role.removed': t('Rolle entzogen', 'Role removed'),
    grant: t('Recht erteilt', 'Permission granted'),
    revoke: t('Recht entzogen', 'Permission revoked'),
  }
  const [page, set] = useState(0),
    [search, query] = useState('')
  const source = useData(
    'audit-logs?' +
      new URLSearchParams({
        grouped: true,
        limit: 20,
        offset: page * 20,
        ...(search.trim() ? { search: search.trim() } : {}),
      }),
    180,
  )
  function account(row, key) {
    const username = row[key]
    const display = row[key + '_name']
    if (!username) return t('Kontodaten ausgeblendet', 'Account details hidden')
    if (!display) return username
    return display + ' (@' + username + (row[key + '_email'] ? ' · ' + row[key + '_email'] : '') + ')'
  }
  return (
    <>
      <h1>{groups.audit}</h1>
      <SearchBox
        label={t('Name, Rolle oder Aktionscode', 'Name, role or action code')}
        value={search}
        onChange={(v) => {
          query(v)
          set(0)
        }}
      />
      <Load source={source}>
        {source.data?.total === 0 && <p>{t('Keine Aktivitäten gefunden.', 'No activity found.')}</p>}
        {source.data?.items.map((row) => {
          const [event, role, p] = row.action.split(':'),
            [group, action] = p?.split('.') || []
          if (row.changes?.length) {
            const grants = row.changes.filter((c) => c.action.startsWith('grant:')).length
            const revokes = row.changes.length - grants
            return (
              <details key={row.id} className="audit-group">
                <summary className="entry">
                  <span>
                    <strong>
                      {t('Berechtigungen geändert', 'Permissions changed')}
                      {row.role_name && ' · ' + row.role_name}
                    </strong>
                    <span className="audit-count">
                      {[
                        grants && grants + t(' erteilt', ' granted'),
                        revokes && revokes + t(' entzogen', ' revoked'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <small>{account(row, 'actor')}</small>
                  </span>
                  <small>{date(row.created_at)}</small>
                </summary>
                <div className="audit-changes">
                  {row.changes.map((change, i) => {
                    const [kind, , permission] = change.action.split(':')
                    return (
                      <div key={i} className="audit-change">
                        <span className={kind === 'grant' ? 'granted' : 'revoked'}>{events[kind]}</span>
                        <span>{permissionName(permission)}</span>
                        <small>{new Date(change.created_at).toLocaleTimeString()}</small>
                      </div>
                    )
                  })}
                </div>
              </details>
            )
          }
          return (
            <div key={row.id} className="entry">
              <div>
                <strong>{events[event] || event}</strong>
                {role && row.role_name && ' · ' + row.role_name}
                {p && ' · ' + (groups[group] || group) + ' / ' + (actions[action] || action)}
                <small>
                  {account(row, 'actor')}
                  {row.target && row.target !== row.actor && ' → ' + account(row, 'target')}
                </small>
              </div>
              <small>{date(row.created_at)}</small>
            </div>
          )
        })}
        <Pager page={page} setPage={set} total={source.data?.total} size={20} />
      </Load>
    </>
  )
}
