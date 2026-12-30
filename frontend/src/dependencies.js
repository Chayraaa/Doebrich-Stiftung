import { createElement } from 'react'
import { actions, groups, t, can } from './core'

export function permissionName(p) {
  const [group, action] = p.split('.')
  return (groups[group] || group) + ' · ' + (actions[action] || action)
}

export function confirmChanges(ask, user, items, { remove = false, role } = {}) {
  const blocked = !can(user, 'roles.manage_permissions') || items.some((p) => !can(user, p))
  const intro = role
    ? t(
        'Die folgenden Rechte werden für alle Mitglieder der Rolle „' +
          role +
          '“ ergänzt. Anschließend wird die Rolle zugewiesen.',
        'These permissions will be added for every member of “' + role + '” before assigning the role.',
      )
    : remove
      ? t(
          'Diese Rechte benötigen die abgewählten Rechte und würden ebenfalls entzogen.',
          'These permissions rely on the removed permissions and will also be revoked.',
        )
      : t(
          'Für diese Auswahl fehlen noch folgende Rechte.',
          'This selection also requires the following permissions.',
        )
  return ask(
    createElement(
      'span',
      null,
      intro,
      ...items.map((p) =>
        createElement('strong', { key: p, className: 'block mt-2' }, permissionName(p)),
      ),
      blocked &&
        createElement(
          'span',
          { className: 'block mt-3' },
          t(
            'Dir fehlt die Berechtigung für diese Änderung.',
            'You are not allowed to make this change.',
          ),
        ),
    ),
    {
      title: t('Abhängige Berechtigungen', 'Permission dependencies'),
      blocked,
      variant: remove ? 'destructive' : 'default',
      ok: role
        ? t('Ergänzen und zuweisen', 'Add and assign')
        : remove
          ? t('Auch entziehen', 'Revoke all')
          : t('Rechte ergänzen', 'Add permissions'),
    },
  )
}
