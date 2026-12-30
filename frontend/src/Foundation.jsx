import { WebsiteResource, Supplements } from './WebsiteResource'
import { useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Plus, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api, can, groups, t, useData, useTask } from './core'
import { Dialog, ErrorText, Load, Submit } from './ui'
import { useAsk } from './dialogs'

const settings = ['foundation', 'donations', 'funding', 'site_settings']
const sections = () => ({
  donations: [
    [
      t('Überweisung', 'Bank transfer'),
      {
        recipient: t('Empfänger', 'Account holder'),
        bank: t('Bank', 'Bank'),
        iban: t('IBAN', 'IBAN'),
        bic: t('BIC', 'BIC'),
        purpose: t('Verwendungszweck Spende', 'Donation reference'),
        capital_purpose: t('Verwendungszweck Zustiftung', 'Endowment reference'),
      },
    ],
    [
      t('Hinweise und Portale', 'Notes and portals'),
      {
        receipt: t('Zuwendungsbestätigung', 'Donation receipts'),
        pdf_path: t('Infoblatt', 'Information sheet'),
        portal_url: t('Spendenportal', 'Spendenportal'),
        gooding_url: t('Gooding', 'Gooding'),
        wecanhelp_url: t('WeCanHelp', 'WeCanHelp'),
      },
    ],
  ],
  funding: [
    [
      t('Förderung', 'Scholarships'),
      {
        overview: t('Einleitung', 'Introduction'),
        application: t('Bewerbung vor Ort', 'Local applications'),
        selection: t('Auswahl', 'Selection'),
        support: t('Begleitung', 'Support'),
      },
    ],
    [
      t('Fristen und Nachweise', 'Deadlines and documents'),
      {
        proposal_due: t('Antragsfrist', 'Application deadline'),
        proposal_text: t('Anträge', 'Applications'),
        annual_due: t('Frist Jahresabrechnung', 'Annual deadline'),
        annual_text: t('Jahresabrechnung', 'Annual accounts'),
        interim_due: t('Frist Zwischenprüfung', 'Interim deadline'),
        interim_text: t('Zwischenprüfung', 'Interim review'),
        rules_path: t('Vergabeordnung', 'Rules'),
      },
    ],
  ],
  site_settings: [
    [
      t('Organisation', 'Organisation'),
      {
        statutes_path: t('Satzung', 'Statutes'),
        volunteers: t('Ehrenamtliche Arbeit', 'Volunteering'),
        cooperation: t('Koordination der Partnerschaft', 'Partnership coordination'),
      },
    ],
    [
      t('Revista und Downloads', 'Revista and downloads'),
      {
        revista_title: t('Name der Zeitschrift', 'Magazine name'),
        revista_text: t('Erscheinungsweise und Inhalt', 'Frequency and content'),
        supplements: 'Revista',
        downloads_path: t('Downloads', 'Downloads'),
      },
    ],
  ],

  foundation: [
    [
      t('Allgemein', 'General'),
      {
        name: t('Vollständiger Name', 'Full name'),
        short_name: t('Kurzname', 'Short name'),
        legal_form: t('Rechtsform', 'Legal form'),
        founded: t('Gründung', 'Founded'),
      },
    ],
    [
      t('Kontakt', 'Contact'),
      {
        contact: t('Ansprechperson', 'Contact person'),
        email: 'E-Mail',
        phone: t('Telefon', 'Phone'),
        street: t('Straße und Hausnummer', 'Street address'),
        postcode: t('Postleitzahl', 'Postal code'),
        city: t('Ort', 'City'),
        revista_email: 'Revista · E-Mail',
        editorial_contact: t('Redaktion', 'Editorial contact'),
      },
    ],
    [
      t('Steuerbegünstigung', 'Tax exemption'),
      {
        tax_office: t('Finanzamt', 'Tax office'),
        tax_notice: t('Bescheid vom', 'Notice date'),
        tax_from: t('Gültig ab', 'Valid from'),
        tax_until: t('Gültig bis', 'Valid until'),
      },
    ],
  ],
  mandates: [
    [
      t('Mitglied', 'Member'),
      {
        name: 'Name',
        position: t('Funktion (optional)', 'Position (optional)'),
        rank: t('Reihenfolge', 'Order'),
      },
    ],
    [
      t('Amtszeit (optional)', 'Term (optional)'),
      { start_date: t('Von', 'From'), end_date: t('Bis einschließlich', 'Through') },
    ],
  ],
  transparency: [
    [
      t('Geschäftsjahr', 'Financial year'),
      { year: t('Jahr', 'Year'), recipients: t('Geförderte', 'Recipients') },
    ],
    [
      t('Einnahmen und Vermögen (€)', 'Income and assets (€)'),
      {
        donations: t('Spenden', 'Donations'),
        returns: t('Zinsen und Erträge', 'Investment income'),
        endowments: t('Zustiftungen und Kapitalrücklage', 'Endowments and reserves'),
        funds: t('Grundstockvermögen', 'Capital stock'),
      },
    ],
    [
      t('Mittelverwendung (€)', 'Expenditure (€)'),
      {
        scholarships: t('Stipendien', 'Scholarships'),
        bank_fees: t('Vermögensverwaltung und Bank', 'Asset and bank fees'),
        operations: t('Öffentlichkeitsarbeit und Geschäftskosten', 'Operating costs and PR'),
        balance: t('Rücklagen und Vorträge (Saldo)', 'Reserves and carryovers (net)'),
      },
    ],
  ],
})
const money = [
  'donations',
  'returns',
  'endowments',
  'funds',
  'scholarships',
  'bank_fees',
  'operations',
  'balance',
]
const berlin = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
const term = (r) =>
  r.end_date && r.end_date < berlin()
    ? t('Beendet', 'Ended')
    : r.start_date > berlin()
      ? t('Geplant', 'Scheduled')
      : t('Aktiv', 'Active')
const status = (r) =>
  !r.published_version
    ? t('Entwurf', 'Draft')
    : r.version === r.published_version
      ? t('Veröffentlicht', 'Published')
      : t('Änderungen ausstehend', 'Changes pending')
const euro = (n) =>
  new Intl.NumberFormat(t('de', 'en'), { style: 'currency', currency: 'EUR' }).format(n / 100)

export default function FoundationAdmin({ kind, user }) {
  const source = useData(kind.replaceAll('_', '-'))
  const [row, select] = useState(null)
  const allow = (a) => can(user, kind + '.' + a)
  const info = settings.includes(kind),
    report = kind === 'transparency'
  const bodies = { board: t('Vorstand', 'Board'), council: t('Beirat', 'Advisory council') }
  const add = report
    ? t('Bericht erstellen', 'Create report')
    : t('Mandat hinzufügen', 'Add mandate')
  const items = source.data?.items || []
  return (
    <>
      <header>
        <h1>{groups[kind]}</h1>
        {!info && allow('create') && (
          <Button onClick={() => select(report ? {} : { rank: items.length + 1, body: 'board' })}>
            <Plus />
            {add}
          </Button>
        )}
      </header>
      <Load source={source}>
        {info && source.data ? (
          <Form
            user={user}
            key={source.data.version}
            {...{ kind, allow, bodies, source }}
            row={source.data}
          />
        ) : (
          (report ? ['reports'] : Object.keys(bodies)).map((body) => {
            const rows = items.filter((r) => report || r.body === body)
            return (
              <section className="mb-8" key={body}>
                {!report && <h2 className="mb-3">{bodies[body]}</h2>}
                {!rows.length && <p>{t('Keine Einträge', 'No entries')}</p>}
                {rows.map((r) => (
                  <button key={r.id || r.year} className="entry" onClick={() => select(r)}>
                    <span className="text-left">
                      <strong>{r.name || r.year}</strong>
                      <small>
                        {report
                          ? euro(r.scholarships) +
                            ' · ' +
                            r.recipients +
                            ' ' +
                            t('Geförderte', 'recipients')
                          : [
                              r.position,
                              r.start_date || r.end_date
                                ? [r.start_date || '…', r.end_date || '…'].join(' – ')
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                      </small>
                    </span>
                    <span className="row">
                      {report ? status(r) : term(r)}
                      <ChevronRight size={17} />
                    </span>
                  </button>
                ))}
              </section>
            )
          })
        )}
      </Load>
      <AnimatePresence>
        {row && (
          <Editor
            {...{ kind, row, source, allow, bodies }}
            title={row.name || row.year || add}
            close={() => select(null)}
          />
        )}
      </AnimatePresence>
    </>
  )
}
function Editor({ title, close, ...props }) {
  const [dirty, setDirty] = useState(false)
  const ask = useAsk()
  return (
    <Dialog
      title={title}
      close={async () => {
        if (!dirty || (await ask(t('Änderungen verwerfen?', 'Discard changes?')))) close()
      }}
    >
      <Form {...props} close={close} dirty={dirty} setDirty={setDirty} />
    </Dialog>
  )
}
function Form({ user, row, kind, allow, source, bodies, close, dirty, setDirty }) {
  const { busy, run, error } = useTask()
  const ask = useAsk()
  const [saved, mark] = useState(false)
  const [values, set] = useState(() =>
    Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k, money.includes(k) ? (v / 100).toFixed(2) : v]),
    ),
  )
  const report = kind === 'transparency',
    info = settings.includes(kind),
    existing = info || !!row.version
  const editable = allow(existing ? 'update' : 'create')
  const path = kind.replaceAll('_', '-') + (existing && !info ? '/' + (row.id || row.year) : '')
  function update(key, value) {
    mark(false)
    setDirty?.(true)
    set({ ...values, [key]: value })
  }
  const cents = (k) => Math.round(Number(values[k] || 0) * 100)
  const income = cents('donations') + cents('returns')
  const difference =
    income -
    ['bank_fees', 'operations', 'balance', 'scholarships'].reduce((sum, k) => sum + cents(k), 0)
  const warning = report && difference ? t('Differenz', 'Difference') + ' ' + euro(difference) : ''
  function save(action) {
    run(async () => {
      if (
        values.supplements &&
        (values.supplements.some((s) => !s.path) ||
          new Set(values.supplements.map((s) => s.issue)).size !== values.supplements.length)
      )
        throw Error(
          t(
            'Pro Ausgabe genau eine Seite oder ein PDF auswählen.',
            'Choose one page or PDF per issue.',
          ),
        )
      const confirm = {
        delete: t('Eintrag endgültig löschen?', 'Delete permanently?'),
        publish:
          t('Diesen Stand veröffentlichen?', 'Publish this version?') +
          (warning ? ' ' + warning : ''),
        unpublish: t('Bericht von der Website entfernen?', 'Withdraw report from website?'),
        save:
          kind === 'donations'
            ? t(
                'Spendenangaben öffentlich ändern? Bitte Empfänger und IBAN prüfen.',
                'Change public donation details? Check the recipient and IBAN.',
              )
            : report
              ? ''
              : t(
                  'Änderungen direkt auf der Website übernehmen?',
                  'Apply changes directly to the website?',
                ),
      }
      if (confirm[action] && !(await ask(confirm[action]))) return
      if (action === 'delete') await api(path + '?version=' + row.version, 'DELETE')
      else if (action !== 'save') await api(path + '/' + action, 'POST', { version: row.version })
      else {
        const data = { ...values }
        delete data.id
        delete data.published_version
        if (report) {
          if (existing) delete data.year
          else data.year = Number(values.year)
          data.recipients = Number(values.recipients)
          data.notes ??= ''
          for (const k of money) data[k] = cents(k)
        }
        if (kind === 'mandates') {
          data.position ??= ''
          data.rank = Number(data.rank)
          data.start_date ||= null
          data.end_date ||= null
        }
        await api(path, existing ? 'PUT' : 'POST', data)
      }
      await source.refresh()
      mark(true)
      close?.()
    })
  }
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (editable) save('save')
      }}
    >
      {kind === 'mandates' && (
        <div className="row">
          {Object.entries(bodies).map(([k, label]) => (
            <Button
              type="button"
              disabled={!editable}
              variant={values.body === k ? 'default' : 'outline'}
              key={k}
              onClick={() => update('body', k)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      {kind === 'donations' && (
        <small>
          {t(
            'PDF und Portal-Links sind optional. Leere Felder blenden die Links aus.',
            'The PDF and portal links are optional. Empty fields hide the links.',
          )}
        </small>
      )}
      {['donations', 'site_settings', 'funding'].includes(kind) && (
        <small>
          {t(
            'Verknüpfte PDFs werden beim Speichern öffentlich zugänglich.',
            'Linked PDFs become public when saved.',
          )}
        </small>
      )}
      {sections()[kind].map(([heading, fields]) => (
        <fieldset
          key={heading}
          disabled={!editable || busy}
          className="grid gap-4 sm:grid-cols-2 rounded-xl border p-4"
        >
          <legend className="px-2 font-semibold">{heading}</legend>
          {Object.entries(fields).map(([key, label]) => {
            if (key === 'supplements')
              return (
                <Supplements
                  key={key}
                  user={user}
                  entries={values.supplements || []}
                  onChange={(v) => update(key, v)}
                />
              )
            if (key.endsWith('_path'))
              return (
                <WebsiteResource
                  key={key}
                  user={user}
                  label={label}
                  documentOnly={key === 'pdf_path'}
                  value={values[key]}
                  onChange={(v) => update(key, v)}
                />
              )

            if (
              [
                'receipt',
                'overview',
                'application',
                'selection',
                'support',
                'proposal_text',
                'annual_text',
                'interim_text',
                'volunteers',
                'cooperation',
                'revista_text',
              ].includes(key)
            )
              return (
                <label key={key} className="sm:col-span-2">
                  {label}
                  <textarea
                    rows={4}
                    required
                    maxLength={2000}
                    className="w-full resize-y rounded-lg border border-[var(--muted)] bg-[var(--side)] px-3.5 py-2.5 font-normal transition-colors focus:border-[var(--accent)] focus:bg-[var(--bg)]"
                    value={values[key] ?? ''}
                    onChange={(e) => update(key, e.target.value)}
                  />
                </label>
              )
            const cost = money.includes(key)
            const type =
              cost || ['rank', 'year', 'recipients'].includes(key)
                ? 'number'
                : key.endsWith('email')
                  ? 'email'
                  : key.endsWith('_date') ||
                      ['founded', 'tax_from', 'tax_until', 'tax_notice'].includes(key)
                    ? 'date'
                    : 'text'
            return (
              <label
                key={key}
                className={
                  (info && key === 'name') || key.endsWith('_url') || key.endsWith('_path')
                    ? 'sm:col-span-2'
                    : ''
                }
              >
                {label}
                <input
                  type={key.endsWith('_url') ? 'url' : type}
                  required={
                    !key.endsWith('_url') &&
                    !['pdf_path', 'position', 'start_date', 'end_date'].includes(key)
                  }
                  min={
                    key === 'year'
                      ? 1900
                      : key === 'end_date'
                        ? values.start_date || undefined
                        : key === 'tax_until'
                          ? values.tax_from
                          : type === 'number' && key !== 'balance'
                            ? 0
                            : undefined
                  }
                  max={key === 'year' ? 2200 : undefined}
                  step={cost ? '0.01' : undefined}
                  readOnly={key === 'year' && existing}
                  value={values[key] ?? ''}
                  onChange={(e) => update(key, e.target.value)}
                />
              </label>
            )
          })}
        </fieldset>
      ))}
      {info &&
        values.tax_until &&
        Date.parse(values.tax_until) < Date.parse(berlin()) + 90 * 86400000 && (
          <p role="status">
            {t('Gültigkeit des Steuerbescheids prüfen.', 'Review the validity of the tax notice.')}
          </p>
        )}
      {report && (
        <>
          <p>
            {t('Operative Einnahmen', 'Operating income')} · {euro(income)}{' '}
            {warning && <strong className="block text-primary">{warning}</strong>}
          </p>
          <label>
            {t('Öffentliche Erläuterungen', 'Public notes')}
            <textarea
              rows={4}
              className="w-full resize-y rounded-lg border border-[var(--muted)] bg-[var(--side)] px-3.5 py-2.5 font-normal transition-colors focus:border-[var(--accent)] focus:bg-[var(--bg)]"
              disabled={!editable}
              maxLength={4000}
              value={values.notes || ''}
              onChange={(e) => update('notes', e.target.value)}
            />
          </label>
          {existing && (
            <small>
              {status(row)}
              {dirty && ' · ' + t('Vor der Freigabe speichern', 'Save before publishing')}
            </small>
          )}
        </>
      )}
      <ErrorText error={error} />
      <div className="row flex-wrap">
        {editable && (
          <Submit busy={busy}>
            {report ? t('Entwurf speichern', 'Save draft') : t('Speichern', 'Save')}
          </Submit>
        )}
        {saved && <span role="status">{t('Gespeichert', 'Saved')}</span>}
        {report && existing && allow('publish') && (
          <>
            {row.published_version !== row.version && (
              <Button type="button" disabled={busy || dirty} onClick={() => save('publish')}>
                {t('Veröffentlichen', 'Publish')}
              </Button>
            )}
            {!!row.published_version && (
              <Button
                type="button"
                variant="outline"
                disabled={busy || dirty}
                onClick={() => save('unpublish')}
              >
                {t('Zurückziehen', 'Withdraw')}
              </Button>
            )}
          </>
        )}
        {!info && existing && allow('delete') && !row.published_version && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => save('delete')}>
            {t('Löschen', 'Delete')}
          </Button>
        )}
      </div>
    </form>
  )
}
