import { confirmChanges } from './dependencies'
import { AnimatePresence } from 'motion/react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAsk } from './dialogs'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useState } from 'react'
import { Plus, Trash2, ChevronRight } from 'lucide-react'
import { api, actions, can, form, groups, t, useData, useTask } from './core'
import { Dialog, ErrorText, Field, Load, Submit } from './ui'
export default function Roles({ user }) {
  const roles = useData('roles'),
    catalog = useData('permissions')
  const { roleId } = useParams(),
    navigate = useNavigate()
  const selected =
    roleId === 'new' && can(user, 'roles.create')
      ? {}
      : roles.data?.roles.find((r) => String(r.id) === roleId)
  function select(role) {
    navigate(role ? '/roles/' + (role.id || 'new') : '/roles')
  }
  return (
    <>
      <header>
        <h1>{groups.roles}</h1>
        {can(user, 'roles.create') && (
          <Button size="lg" onClick={() => select({})}>
            <Plus />
            {t('Neue Rolle', 'New role')}
          </Button>
        )}
      </header>
      <Load source={roles}>
        {roles.data?.roles.map((role) => (
          <button key={role.id} className="entry" onClick={() => select(role)}>
            <span>
              <strong>{role.name}</strong>
              <small>{role.description}</small>
            </span>
            <span className="row">
              {role.permissions.length} {t('Berechtigungen', 'Permissions')}
              <ChevronRight />
            </span>
          </button>
        ))}
      </Load>
      <AnimatePresence>
        {selected && (
          <Dialog title={selected.name || t('Neue Rolle', 'New role')} close={() => select(null)}>
            <Load source={catalog}>
              {catalog.data && (
                <RoleEditor
                  key={selected.id}
                  user={user}
                  role={selected}
                  catalog={catalog.data.permissions}
                  dependencies={catalog.data.dependencies}
                  changed={async (role) => {
                    await roles.refresh()
                    select(role)
                  }}
                />
              )}
            </Load>
          </Dialog>
        )}
      </AnimatePresence>
    </>
  )
}
function RoleEditor({ user, role, catalog, dependencies = {}, changed }) {
  const ask = useAsk()
  const { busy, run, error } = useTask()
  const allowed = (p) => can(user, p)
  const original = role.permissions || []
  const [rights, set] = useState(original)
  const editable = !role.is_system && original.every(allowed)
  const modify = editable && allowed('roles.manage_permissions')
  const metadata = editable && (!role.id || allowed('roles.update'))
  const path = 'roles/' + role.id
  async function toggle(items, checked) {
    const next = new Set(rights)
    for (const p of items) {
      if (checked) next.add(p)
      else next.delete(p)
    }
    const extra = new Set()
    if (checked) {
      for (const p of items) for (const dep of dependencies[p] || []) if (!next.has(dep)) extra.add(dep)
    } else {
      for (const p of next) if (dependencies[p]?.some((dep) => items.includes(dep))) extra.add(p)
    }
    if (extra.size && !(await confirmChanges(ask, user, [...extra], { remove: !checked }))) return
    for (const p of extra) {
      if (checked) next.add(p)
      else next.delete(p)
    }
    set([...next])
  }
  const grant = rights.filter((p) => !original.includes(p)),
    revoke = original.filter((p) => !rights.includes(p))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = form(e)
        run(async () => {
          if (!role.id) {
            await changed(await api('roles', 'POST', data))
            return
          }
          if (metadata && (role.name !== data.name || (role.description || '') !== data.description))
            await api(path, 'PATCH', data)
          if (grant.length || revoke.length) await api(path + '/permissions', 'PATCH', { grant, revoke })
          await changed(null)
        })
      }}
    >
      <Field label="Name" name="name" disabled={!metadata} defaultValue={role.name} maxLength={80} />
      <Field
        label={t('Beschreibung', 'Description')}
        name="description"
        disabled={!metadata}
        required={false}
        defaultValue={role.description || ''}
        maxLength={255}
      />
      {role.id && (
        <>
          <h3>
            {t('Berechtigungen', 'Permissions')} · {rights.length}
          </h3>
          {Object.entries(Object.groupBy(catalog, (p) => p.split('.')[0])).map(([key, items]) => {
            const available = items.filter(allowed),
              all = available.every((p) => rights.includes(p))
            return (
              <details key={key}>
                <summary>
                  {groups[key] || key}{' '}
                  <small>
                    {items.filter((p) => rights.includes(p)).length} / {items.length}
                  </small>
                </summary>
                {modify && !!available.length && (
                  <button type="button" className="text" onClick={() => toggle(available, !all)}>
                    {all ? t('Alle abwählen', 'Deselect all') : t('Alle auswählen', 'Select all')}
                  </button>
                )}
                {items.map((p) => (
                  <label key={p} className="check">
                    <Checkbox
                      checked={rights.includes(p)}
                      disabled={!modify || !allowed(p)}
                      onCheckedChange={(checked) => toggle([p], checked)}
                    />
                    {actions[p.split('.')[1]] || p}
                  </label>
                ))}
              </details>
            )
          })}
        </>
      )}
      <div className="sticky">
        <ErrorText error={error} />
        <div className="row">
          {metadata || modify ? (
            <Submit busy={busy}>{role.id ? t('Speichern', 'Save') : t('Neue Rolle', 'New role')}</Submit>
          ) : null}
          {role.id && editable && allowed('roles.delete') && (
            <button
              type="button"
              disabled={busy}
              className="danger"
              onClick={async () => {
                if (await ask(role.name + ' – ' + t('Rolle löschen?', 'Delete role?')))
                  run(async () => {
                    await api(path, 'DELETE')
                    await changed(null)
                  })
              }}
            >
              <Trash2 />
              {actions.delete}
            </button>
          )}
        </div>
      </div>
    </form>
  )
}
