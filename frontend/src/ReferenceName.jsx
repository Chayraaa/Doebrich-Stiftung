import { useId, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import ISO from 'iso-639-1'
import countries from 'i18n-iso-countries/codes.json'
import { Input } from '@/components/ui/input'
import { Field } from './ui'
import { language, t } from './core'

function normalize(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
}

function catalog(languages, locale) {
  const type = languages ? 'language' : 'region'
  const de = new Intl.DisplayNames('de', { type })
  const en = new Intl.DisplayNames('en', { type })
  const codes = languages ? ISO.getAllCodes() : countries.map(([code]) => code)
  return codes
    .map((code) => {
      const name = (locale === 'de' ? de : en).of(code)
      const native = languages ? ISO.getNativeName(code) : ''
      return {
        code,
        name,
        native,
        keys: [de.of(code), en.of(code), native, code].filter(Boolean).map(normalize),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, locale))
}

export default function ReferenceName({ record, languages, editable }) {
  const locale = language
  const options = useMemo(() => catalog(languages, locale), [languages, locale])
  const [text, setText] = useState(record.name || '')
  const [open, show] = useState(false)
  const [index, focus] = useState(0)
  const [custom, setCustom] = useState(false)
  const id = useId()
  const reduced = useReducedMotion()
  const term = normalize(text)
  const matches = options.filter((item) => item.keys.some((key) => key.includes(term)))
  const rank = (item) =>
    item.keys.includes(term) ? 0 : item.keys.some((key) => key.startsWith(term)) ? 1 : 2
  const results = matches.sort((a, b) => rank(a) - rank(b)).slice(0, 7)
  const selected =
    record.id && text === record.name
      ? { code: record.iso_code }
      : options.find((item) => term === normalize(item.name)) ||
        results.find((item) => item.keys.includes(term))
  const visible = open && results.length > 0
  function choose(item) {
    setText(item.name)
    show(false)
    focus(0)
  }
  if (languages && (record.code || custom))
    return (
      <>
        <Field label="Name" name="name" disabled={!editable} defaultValue={text} maxLength={100} />
        <Field
          label={t('Eigenbezeichnung', 'Native name')}
          name="native_name"
          disabled={!editable}
          defaultValue={record.native_name}
          maxLength={100}
        />
        <Field
          label={t('Sprachcode', 'Language code')}
          name="code"
          disabled={!!record.code || !editable}
          defaultValue={record.code}
          pattern="[a-zA-Z]{2,3}(-[a-zA-Z0-9]{1,8})*"
          maxLength={35}
          placeholder="pt-BR"
        />
        {custom && (
          <button type="button" className="text" onClick={() => setCustom(false)}>
            {t('Zur Sprachauswahl', 'Back to language list')}
          </button>
        )}
      </>
    )
  return (
    <>
      <div className="relative grid gap-2">
        <label htmlFor={id}>Name</label>
        <Input
          id={id}
          role="combobox"
          aria-expanded={visible}
          aria-autocomplete="list"
          aria-controls={visible ? id + '-list' : undefined}
          aria-activedescendant={visible ? id + '-' + index : undefined}
          value={text}
          required
          autoComplete="off"
          disabled={!editable}
          maxLength={100}
          placeholder={
            languages ? t('Sprache suchen', 'Find language') : t('Land suchen', 'Find country')
          }
          onChange={(e) => {
            setText(e.target.value)
            show(true)
            focus(0)
          }}
          onBlur={() => show(false)}
          onClick={() => {
            show(true)
            focus(0)
          }}
          onInvalid={(e) =>
            e.target.setCustomValidity(
              t('Bitte einen Vorschlag auswählen.', 'Please choose a suggestion.'),
            )
          }
          ref={(node) => {
            node?.setCustomValidity(
              selected ? '' : t('Bitte einen Vorschlag auswählen.', 'Please choose a suggestion.'),
            )
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.preventDefault()
              e.stopPropagation()
              show(false)
            }
            if (e.key === 'Enter' && visible) {
              e.preventDefault()
              choose(results[index])
            }
            if (['ArrowDown', 'ArrowUp'].includes(e.key) && results.length) {
              e.preventDefault()
              const next = open
                ? (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
                : 0
              focus(next)
              show(true)
              document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }}
        />
        <AnimatePresence>
          {visible && (
            <motion.div
              id={id + '-list'}
              role="listbox"
              className="reference-options"
              initial={{ opacity: 0, y: reduced ? 0 : -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduced ? 0 : -4 }}
              transition={{ duration: reduced ? 0 : 0.15 }}
            >
              {results.map((item, i) => (
                <div
                  key={item.code}
                  role="option"
                  aria-selected={i === index}
                  id={id + '-' + i}
                  className="choice-item"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => focus(i)}
                  onClick={() => choose(item)}
                >
                  <span>
                    {item.name}
                    {languages && item.native !== item.name && <small>{item.native}</small>}
                  </span>
                  <small>{item.code}</small>
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <input type="hidden" name="name" value={text === record.name ? text : selected?.name || text} />
      <Field
        label={languages ? t('Sprachcode', 'Language code') : 'ISO-Code'}
        name={languages ? 'code' : 'iso_code'}
        readOnly
        value={selected?.code || ''}
        placeholder="—"
      />
      {languages && (
        <>
          <Field
            label={t('Eigenbezeichnung', 'Native name')}
            name="native_name"
            readOnly
            value={selected?.native || ''}
            placeholder="—"
          />
          <button type="button" className="text" onClick={() => setCustom(true)}>
            {t('Weitere Sprachvariante eingeben', 'Enter another language variant')}
          </button>
        </>
      )}
    </>
  )
}
