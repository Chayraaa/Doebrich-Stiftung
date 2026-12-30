import { Select } from '@/components/ui/select'
import { useState } from 'react'
import * as Popover from '@radix-ui/react-popover'
import { Columns3, ListFilter, X } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from './core'
import { labels, filterFields, split, cleanFilters } from './catalogFilters'

function Panel({ children, title }) {
  return (
    <Popover.Portal>
      <Popover.Content
        className="catalog-panel"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        aria-label={title}
      >
        <div className="catalog-bar">
          <strong>{title}</strong>
          <Popover.Close asChild>
            <Button variant="ghost" size="icon" aria-label={t('Schließen', 'Close')}>
              <X />
            </Button>
          </Popover.Close>
        </div>
        {children}
      </Popover.Content>
    </Popover.Portal>
  )
}

function Check({ checked, change, children, disabled }) {
  return (
    <label className="catalog-check">
      <Checkbox disabled={disabled} checked={checked} onCheckedChange={change} />
      {children}
    </label>
  )
}

export function ColumnMenu({ table, reset }) {
  const title = t('Ansicht', 'View')
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button variant="outline">
          <Columns3 />
          {title}
        </Button>
      </Popover.Trigger>
      <Panel title={title}>
        <div className="catalog-fields">
          {table.getAllLeafColumns().map((c) => (
            <Check
              key={c.id}
              disabled={!c.getCanHide()}
              checked={c.getIsVisible()}
              change={(v) => c.toggleVisibility(v)}
            >
              {c.columnDef.header}
            </Check>
          ))}
        </div>
        <Button variant="ghost" onClick={reset}>
          {t('Standardansicht', 'Default view')}
        </Button>
      </Panel>
    </Popover.Root>
  )
}

function FilterForm({ ctx, filters, apply }) {
  const [draft, set] = useState(filters)
  const fields = filterFields(ctx, draft)
  const invalid =
    (draft.from && draft.to && draft.from > draft.to) ||
    (draft.period_from && draft.period_to && draft.period_from > draft.period_to)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        apply(cleanFilters(ctx, draft))
      }}
    >
      <div className="catalog-fields">
        {fields.map(({ title, key, label, format, items, multi }) => {
          if (title) return <h3 key={title}>{title}</h3>
          const value = draft[key] || ''
          function change(v) {
            const next = { ...draft, [key]: v }
            if (key === 'range' && v !== 'custom') {
              delete next.from
              delete next.to
            }
            if (key === 'kinds') return set(cleanFilters(ctx, next))
            set(next)
          }
          if (multi) {
            const checked = split(value)
            return (
              <fieldset key={key}>
                <legend>{label}</legend>
                <div className="catalog-checks">
                  {items.map(([id, text]) => (
                    <Check
                      key={id}
                      checked={checked.includes(id)}
                      change={(on) =>
                        change((on ? [...checked, id] : checked.filter((i) => i !== id)).join(','))
                      }
                    >
                      {text}
                    </Check>
                  ))}
                  {!items.length && <small>{t('Keine Einträge', 'No entries')}</small>}
                </div>
              </fieldset>
            )
          }
          if (items)
            return (
              <label key={key}>
                {label}
                <Select
                  label={label}
                  value={value}
                  onChange={change}
                  options={[
                    [
                      '',
                      key === 'translation'
                        ? t('Vorhanden', 'Present')
                        : key === 'date_field'
                          ? labels().updated_at
                          : t('Alle', 'All'),
                    ],
                    ...items,
                  ]}
                />
              </label>
            )
          const numeric = ['years', 'numbers'].includes(format)
          return (
            <label key={key}>
              {label}
              <Input
                type={format === 'date' ? 'date' : 'text'}
                maxLength={numeric ? 512 : key === 'location' ? 255 : 100}
                placeholder={numeric ? (format === 'years' ? '2025, 2026' : '32, 33') : undefined}
                pattern={numeric ? '[0-9]+(, *[0-9]+)*' : undefined}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            </label>
          )
        })}
        {invalid && <p role="alert">{t('Bitte den Zeitraum prüfen.', 'Check the date range.')}</p>}
      </div>
      <div className="catalog-bar">
        <Button type="button" variant="ghost" onClick={() => set({})}>
          {t('Zurücksetzen', 'Reset')}
        </Button>
        <Button disabled={!!invalid}>{t('Anwenden', 'Apply')}</Button>
      </div>
    </form>
  )
}

export function FilterMenu({ ctx, filters, apply }) {
  const [open, setOpen] = useState(false)
  const count = Object.keys(filters).length
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button variant="outline">
          <ListFilter />
          Filter{count ? ' (' + count + ')' : ''}
        </Button>
      </Popover.Trigger>
      <Panel title="Filter">
        <FilterForm
          ctx={ctx}
          filters={filters}
          apply={(next) => {
            apply(next)
            setOpen(false)
          }}
        />
      </Panel>
    </Popover.Root>
  )
}

export function Chips({ ctx, filters, apply, reset }) {
  if (!Object.keys(filters).length) return null
  return (
    <div className="catalog-chips">
      {filterFields(ctx, filters).map(({ key, label, multi, items }) => {
        if (!filters[key]) return null
        const values = multi ? split(filters[key]) : [filters[key]]
        return values.map((v) => {
          const text = items?.find(([id]) => id === v)?.[1] || v
          const caption = label + ' · ' + text
          return (
            <button
              key={key + v}
              title={t('Entfernen', 'Remove') + ' ' + caption}
              onClick={() =>
                apply(
                  cleanFilters(ctx, { ...filters, [key]: values.filter((i) => i !== v).join(',') }),
                )
              }
            >
              {caption}
              <X />
            </button>
          )
        })
      })}
      <Button variant="ghost" onClick={reset}>
        {t('Filter zurücksetzen', 'Reset filters')}
      </Button>
    </div>
  )
}
