import { permissionName } from './dependencies'
import { useState } from 'react'
import { actions, date, groups, t, useData } from './core'
import { Load, Pager, SearchBox } from './ui'
export default function Audit() {
  const events = {
    ...Object.fromEntries(
      [
        'upload',
        'overwrite',
        'copy',
        'create_folder',
        'move',
        'delete',
        'rename',
        'purge',
        'restore',
        'download',
      ].map((key) => ['explorer.' + key, groups.explorer + ' · ' + actions[key]]),
    ),
    'explorer.access': t('Ordnerfreigaben geändert', 'Folder access changed'),
    'explorer.preview': t('Dateivorschau geöffnet', 'File preview opened'),
    'church.created': t('Kirche angelegt', 'Church created'),
    'church.updated': t('Kirche geändert', 'Church updated'),
    'church.deleted': t('Kirche gelöscht', 'Church deleted'),
    'recipient.created': t('Stipendiat angelegt', 'Scholarship recipient created'),
    'recipient.updated': t('Stipendiat geändert', 'Scholarship recipient updated'),
    'recipient.deleted': t('Stipendiat gelöscht', 'Scholarship recipient deleted'),
    'country.created': t('Land angelegt', 'Country created'),
    'country.updated': t('Land geändert', 'Country updated'),
    'country.deleted': t('Land gelöscht', 'Country deleted'),
    'language.reordered': t('Sprachreihenfolge geändert', 'Languages reordered'),
    'language.created': t('Sprache angelegt', 'Language created'),
    'language.updated': t('Sprache geändert', 'Language updated'),
    'language.deleted': t('Sprache gelöscht', 'Language deleted'),
    'user.created': t('Konto angelegt', 'Account created'),
    'user.updated': t('Konto geändert', 'Account updated'),
    'user.deleted': t('Konto gelöscht', 'Account deleted'),
    'user.password_reset': t('Passwort zurückgesetzt', 'Password reset'),
    'user.password_changed': t('Passwort geändert', 'Password changed'),
    'donations.updated': t('Spenden geändert', 'Donations updated'),
    'funding.updated': t('Stipendienvergabe geändert', 'Scholarship rules updated'),
    'site_settings.updated': t('Website-Angaben geändert', 'Website details updated'),
    'foundation.updated': t('Stiftungsdaten geändert', 'Foundation details updated'),
    'mandates.created': t('Mandat angelegt', 'Mandate created'),
    'mandates.updated': t('Mandat geändert', 'Mandate updated'),
    'mandates.deleted': t('Mandat gelöscht', 'Mandate deleted'),
    'transparency.created': t('Transparenzbericht erstellt', 'Report created'),
    'transparency.updated': t('Transparenzbericht geändert', 'Report updated'),
    'transparency.deleted': t('Transparenzbericht gelöscht', 'Report deleted'),
    'transparency.published': t('Transparenzbericht veröffentlicht', 'Report published'),
    'transparency.unpublished': t('Transparenzbericht zurückgezogen', 'Report withdrawn'),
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
    if (username === '[deleted]') return t('Gelöschtes Konto', 'Deleted account')
    const display = row[key + '_name']
    if (!username) return t('Kontodaten ausgeblendet', 'Account details hidden')
    if (!display) return username
    return (
      display + ' (@' + username + (row[key + '_email'] ? ' · ' + row[key + '_email'] : '') + ')'
    )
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
        {source.data?.total === 0 && (
          <p>{t('Keine Aktivitäten gefunden.', 'No activity found.')}</p>
        )}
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
                        <span className={kind === 'grant' ? 'granted' : 'revoked'}>
                          {events[kind]}
                        </span>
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
                {(event.startsWith('transparency.') ||
                  event.startsWith('country.') ||
                  event.startsWith('language.')) &&
                  role &&
                  ' · ' + role}
                {row.record_name && ' · ' + row.record_name}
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
