import { useFoundation } from './foundation'
import { PartnerCards } from './Cards'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  ArrowRight,
  GraduationCap,
  Users,
  Landmark,
  Globe2,
  ScrollText,
  BookOpen,
} from 'lucide-react'

function Topic({ title, children, to, icon: Icon }) {
  return (
    <Link
      className="topic"
      reloadDocument={to.startsWith('/media/')}
      to={to.startsWith('/') ? to : '/de/' + to}
    >
      <span>
        <Icon />
        <ArrowUpRight />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </Link>
  )
}
function Intro({ title, children, aside }) {
  return (
    <div className="intro-layout">
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {aside}
    </div>
  )
}
const euro = (n) =>
  new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: n % 100 ? 2 : 0,
  }).format(n / 100)
const date = (s) => new Date(s + 'T12:00:00').toLocaleDateString('de-DE')
function Figures({ selected }) {
  const { reports } = useFoundation()
  const r = selected || reports[0]
  if (!r) return null
  return (
    <Link className="figures" to="/de/transparenz">
      <span>
        Förderung {r.year} <ArrowUpRight />
      </span>
      <div>
        <p>
          <strong>{r.recipients}</strong>Geförderte
        </p>
        <p>
          <strong>{euro(r.scholarships)}</strong>Stipendien
        </p>
      </div>
    </Link>
  )
}
function More({ to, children }) {
  return (
    <Link
      className="more-link"
      reloadDocument={to.startsWith('/media/')}
      to={to.startsWith('/') ? to : '/de/' + to}
    >
      {children}
      <ArrowRight />
    </Link>
  )
}
function Foundation() {
  const { funding, site_settings: site } = useFoundation()
  const year = useFoundation().foundation?.founded.slice(0, 4) || '2004'
  return (
    <>
      <Intro title="Die Stiftung" aside={<Figures />}>
        Annette und Wolfgang Döbrich gründeten die Stiftung {year}. Sie unterstützt junge Menschen
        in Zentralamerika, deren Familien Schulgebühren, Prüfungen oder den Weg zur Ausbildung nicht
        bezahlen können.
      </Intro>
      <div className="topics">
        <Topic icon={GraduationCap} title="Stipendien" to="stipendiatinnen">
          Wer gefördert wird und wie die Auswahl vor Ort abläuft.
        </Topic>
        <Topic icon={Globe2} title="Partnerkirchen" to="partnerkirchen">
          Die Gemeinden begleiten die Jugendlichen während ihrer Ausbildung.
        </Topic>
        <Topic icon={Users} title="Vorstand und Beirat" to="die-stiftung/gremien">
          Wer über die Förderung entscheidet und die Stiftung ehrenamtlich trägt.
        </Topic>
      </div>
      <section className="info-columns">
        <div>
          <h2>Wie die Stiftung entstand</h2>
          <p>
            Als Lateinamerikabeauftragter der bayerischen Landeskirche lernte Wolfgang Döbrich
            Jugendliche kennen, die ihre Ausbildung abbrechen mussten, um zum Lebensunterhalt ihrer
            Familien beizutragen.
          </p>
          <p>
            Aus den Kontakten zu den lutherischen Gemeinden entstand die Idee, Stipendien über
            mehrere Jahre zu finanzieren. Heute tragen Spenden und Erträge aus dem Stiftungsvermögen
            die Förderung.
          </p>
          <More to="die-stiftung/stiftungsleben">Begegnungen und Stiftungsfeste</More>
        </div>
        <div className="timeline">
          {[
            [
              '1995',
              'Die bayerische Landeskirche und die Gemeinschaft lutherischer Kirchen in Zentralamerika (CILCA) schließen einen Partnerschaftsvertrag.',
            ],
            [
              year,
              'Die Stiftung beginnt als Unterstiftung der Lieselotte und Rosina Heinrich-Stiftung.',
            ],
            [
              '2008',
              'Mit 51.000 Euro Grundstockvermögen wird sie als selbstständige kirchliche Stiftung des öffentlichen Rechts anerkannt.',
            ],
            ['2023', 'Das Grundstockvermögen überschreitet eine halbe Million Euro.'],
          ].map(([year, desc]) => (
            <div key={year}>
              <b>{year}</b>
              <p>{desc}</p>
            </div>
          ))}
        </div>
      </section>
      <div className="info-columns">
        <div>
          <h2>Stiftungszweck</h2>
          <p>
            Die Stiftung fördert Kinder, Jugendliche und junge Erwachsene, auch bei der Ausbildung
            für den kirchlichen Dienst. In Einzelfällen bezuschusst sie die Renovierung oder
            Ausstattung kirchlicher Schulen und Ausbildungszentren.
          </p>
          <p>
            Der christliche Glaube und die Verbundenheit zwischen den Gemeinden in Bayern und
            Zentralamerika prägen die Arbeit der Stiftung.
          </p>
        </div>
        <div className="info-links">
          <More to="transparenz">Finanzen und Aufsicht</More>
          <More to={site?.statutes_path || 'transparenz/satzung-2021'}>Satzung</More>
          <More to={funding?.rules_path || 'die-stiftung/stiftungszweck/vergabeordnung-2023'}>
            Vergabeordnung
          </More>
          <More to="die-stiftung/ppt-praesentation">Stiftung im Film</More>
          <More to="datenschutz/kontakt">Kontakt</More>
        </div>
      </div>
    </>
  )
}
function Scholarships() {
  const { funding } = useFoundation()
  return (
    <>
      <Intro
        title="Stipendien"
        aside={
          <Topic icon={Users} title="Geförderte Personen" to="profile">
            Aktuelle und ehemalige Stipendiatinnen und Stipendiaten nach Land finden.
          </Topic>
        }
      >
        {funding?.overview}
      </Intro>
      <h2>Von der Bewerbung bis zum Abschluss</h2>
      <div className="steps">
        {[
          ['Bewerbung vor Ort', funding?.application],
          ['Auswahl', funding?.selection],
          ['Begleitung', funding?.support],
        ].map(([label, copy], i) => (
          <div key={label}>
            <b>0{i + 1}</b>
            <h3>{label}</h3>
            <p>{copy}</p>
          </div>
        ))}
      </div>
      <section className="info-columns">
        <div>
          <h2>Aus den Jahresberichten der Geförderten</h2>
          <p>
            In der Revista und den öffentlichen Profilen berichten wir über Fortschritte, Abschlüsse
            und Unterbrechungen. Zum Schutz der Privatsphäre verwenden wir in den Profilen Vornamen
            und ausgewählte Angaben.
          </p>
        </div>
        <div className="info-links">
          <More to="profile">Stipendienprofile</More>
          <More to="revista">Revista lesen</More>
          <More to={funding?.rules_path || 'die-stiftung/stiftungszweck/vergabeordnung-2023'}>
            Vergabeordnung
          </More>
        </div>
      </section>
    </>
  )
}
function Partners({ live }) {
  const { site_settings: site } = useFoundation()
  return (
    <>
      <Intro
        title="Partnerkirchen"
        aside={
          <Topic title="Reiseberichte" icon={Globe2} to="partnerkirchen/reiseberichte">
            Begegnungen mit Gemeinden und Geförderten vor Ort.
          </Topic>
        }
      >
        Die Partnerkirchen in Zentralamerika schlagen Jugendliche für ein Stipendium vor. Ihre
        Komitees kennen die Familien, die Schulen und die Ausbildungsmöglichkeiten vor Ort.
      </Intro>
      <PartnerCards
        items={live
          .filter((n) => n.type === 'church_information')
          .sort((a, b) => (a.countries?.[0] || '').localeCompare(b.countries?.[0] || '', 'de'))}
        profiles={live.filter((n) => n.type === 'scholarship_profile')}
      />
      <div className="info-columns">
        <h2>Zusammenarbeit mit der CILCA</h2>
        <div>
          <p>
            Die Gemeinschaft lutherischer Kirchen in Zentralamerika (CILCA) entstand 1991. Seit 1995
            verbindet sie ein Partnerschaftsvertrag mit der Evangelisch-Lutherischen Kirche in
            Bayern.
          </p>
          <p>{site?.cooperation}</p>
          <More to="partnerkirchen/cilca-gesamt">Dokumente der CILCA</More>
        </div>
      </div>
    </>
  )
}
function Donations() {
  const { reports, donations: d } = useFoundation()
  if (!d) return null
  return (
    <>
      <Intro
        title="Spenden"
        aside={
          <Topic
            title={reports.length ? 'Finanzen ' + reports[0].year : 'Finanzen'}
            icon={Landmark}
            to="transparenz"
          >
            Einnahmen, Ausgaben und Stiftungsvermögen im Überblick.
          </Topic>
        }
      >
        Sie können direkt ein Stipendium finanzieren oder mit einer Zustiftung das Kapital erhöhen,
        aus dessen Erträgen die Stiftung langfristig Stipendien vergibt.
      </Intro>
      <section className="info-columns">
        <div>
          <h2>Überweisung</h2>
          <dl className="ledger">
            {[
              ['Empfänger', d.recipient],
              ['Bank', d.bank],
              ['IBAN', d.iban],
              ['BIC', d.bic],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2>Verwendungszweck</h2>
          <p>
            Für eine direkte Förderung geben Sie <strong>„{d.purpose}“</strong> an. Für eine
            Zustiftung verwenden Sie <strong>„{d.capital_purpose}“</strong>.
          </p>
          <p>{d.receipt}</p>
          {d.pdf_path && (
            <a className="more-link" href={d.pdf_path}>
              Infoblatt zum Dauerauftrag (PDF)
              <ArrowUpRight />
            </a>
          )}
        </div>
      </section>
      <div className="info-columns">
        <div>
          <h2>Online unterstützen</h2>
          <p>
            Über die Spendenportale können Sie direkt spenden.
            {(d.wecanhelp_url || d.gooding_url) &&
              ' Bei teilnehmenden Shops fließt auch über einen Einkauf eine Provision an die Stiftung.'}
          </p>
        </div>
        <div className="info-links">
          {d.portal_url && (
            <a href={d.portal_url}>
              Spendenportal <ArrowUpRight />
            </a>
          )}
          {d.wecanhelp_url && <More to="spenden/wecanhelp">WeCanHelp</More>}
          {d.gooding_url && (
            <a href={d.gooding_url}>
              Gooding <ArrowUpRight />
            </a>
          )}
          <More to="home">Weitere Möglichkeiten</More>
        </div>
      </div>
    </>
  )
}
function Finances() {
  const { foundation: f, reports, site_settings: site } = useFoundation()
  const [params] = useSearchParams()
  const r = reports.find((item) => String(item.year) === params.get('jahr')) || reports[0]
  return (
    <>
      <Intro title="Transparenz" aside={<Figures selected={r} />}>
        Die Stiftung orientiert sich an der Initiative Transparente Zivilgesellschaft.{' '}
        {r && (
          <>
            Die Zahlen für {r.year} stammen aus der Buchhaltung zum 31. Dezember. Späte
            Zahlungseingänge können zu Abweichungen vom Jahresbericht führen.
          </>
        )}
      </Intro>
      {reports.length > 1 && (
        <nav aria-label="Geschäftsjahr" className="flex flex-wrap gap-3">
          {reports.map((item) => (
            <Link
              className="rounded-xl border px-4 py-2 aria-[current=page]:bg-pink-100"
              key={item.year}
              aria-current={r === item ? 'page' : undefined}
              to={'?jahr=' + item.year}
            >
              {item.year}
            </Link>
          ))}
        </nav>
      )}
      {r && (
        <div className="info-columns">
          {[
            [
              'Einnahmen ' + r.year,
              [
                ['Spenden für den Stiftungszweck', euro(r.donations)],
                ['Zinsen und Erträge', euro(r.returns)],
                ['Summe operative Einnahmen', euro(r.donations + r.returns), 'subtotal'],
                ['Zustiftungen und Kapitalrücklage', euro(r.endowments)],
              ],
            ],
            [
              'Mittelverwendung ' + r.year,
              [
                ['Stipendien', euro(r.scholarships)],
                ['Konto, Depot und Vermögensverwaltung', euro(r.bank_fees)],
                ['Öffentlichkeitsarbeit und Geschäftskosten', euro(r.operations)],
                ['Rücklagen und Vorträge (Saldo)', euro(r.balance)],
                [
                  'Summe Mittelverwendung',
                  euro(r.scholarships + r.bank_fees + r.operations + r.balance),
                  'subtotal',
                ],
              ],
            ],
          ].map(([title, rows]) => (
            <div key={title}>
              <h2>{title}</h2>
              <dl className="ledger">
                {rows.map(([k, v, style]) => (
                  <div key={k} className={style}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      <div className="info-columns">
        <div>
          <h2>Vermögen und Förderung</h2>
          {r && (
            <>
              <p>
                Zum Jahresende {r.year} betrug das nominale Grundstockvermögen {euro(r.funds)}. Die
                Stiftung verwendet die Erträge für Stipendien. Die Kapitalrücklage kann in
                besonderen Fällen auch direkt eingesetzt werden.
              </p>
              <p className="whitespace-pre-line">{r.notes}</p>
            </>
          )}
          <More to="die-stiftung/jahresberichte">Jahresberichte lesen</More>
        </div>
        <div>
          <h2>Rechtsform und Kontrolle</h2>
          {f && (
            <>
              <p>
                {f.name} · {f.legal_form} mit Sitz in {f.city}. Die Stiftung wurde{' '}
                {f.founded.slice(0, 4)} gegründet und unterliegt der Aufsicht der
                Evangelisch-Lutherischen Kirche in Bayern. Sie ist mit keiner anderen Stiftung
                gesellschaftsrechtlich verbunden.
              </p>
              <p>
                Steuerbegünstigung laut Bescheid vom {date(f.tax_notice)} ({f.tax_office}) für den
                Zeitraum {date(f.tax_from)} bis {date(f.tax_until)}.
              </p>
            </>
          )}
          <div className="info-links">
            <More to={site?.statutes_path || 'transparenz/satzung-2021'}>Satzung</More>
            <More to="die-stiftung/gremien">Gremien und Ehrenamt</More>
            <More to="datenschutz/impressum">Anschrift und Impressum</More>
          </div>
        </div>
      </div>
    </>
  )
}
function Governance() {
  const { mandates, site_settings: site } = useFoundation()
  const members = (body) =>
    mandates
      .filter((m) => m.body === body)
      .map((m, i) => (
        <li key={i}>
          {m.name}
          {m.position && <strong>{m.position}</strong>}
        </li>
      ))
  return (
    <>
      <Intro
        title="Vorstand und Beirat"
        aside={
          <Topic
            icon={ScrollText}
            title="Satzung"
            to={site?.statutes_path || 'transparenz/satzung-2021'}
          >
            Aufgaben und Berufung der Gremien.
          </Topic>
        }
      >
        Der Vorstand entscheidet über die Arbeit der Stiftung. Der Beirat unterstützt ihn bei der
        Vergabe von Stipendien und bei Finanzfragen. Die Amtszeit beider Gremien beträgt sechs
        Jahre.
      </Intro>
      <div className="governance">
        <div>
          <h2>Vorstand</h2>
          <p>
            Dem Vorstand gehören ein Mitglied der Stifterfamilie, ein Mitglied der Landessynode und
            der Landesbischof oder eine von ihm benannte Vertretung an.
          </p>
          <ul className="board-list">{members('board')}</ul>
        </div>
        <div>
          <h2>Beirat</h2>
          <p>Die Stifter berufen die Mitglieder des Beirats.</p>
          <ul className="council-list">{members('council')}</ul>
        </div>
      </div>
      <div className="info-columns">
        <h2>Ehrenamtliche Arbeit</h2>
        <p>{site?.volunteers}</p>
      </div>
    </>
  )
}
export function RevistaIntro() {
  const { foundation, site_settings: site } = useFoundation()
  return (
    <div className="edition">
      <BookOpen />
      <div>
        <h2>{site?.revista_title}</h2>
        <p>{site?.revista_text}</p>
        <a
          className="more-link"
          href={foundation ? 'mailto:' + foundation.revista_email + '?subject=Revista' : undefined}
        >
          Per E-Mail oder gedruckt bestellen
          <ArrowUpRight />
        </a>
      </div>
    </div>
  )
}
const information = {
  'die-stiftung': Foundation,
  stipendiatinnen: Scholarships,
  partnerkirchen: Partners,
  spenden: Donations,
  transparenz: Finances,
  'die-stiftung/gremien': Governance,
}

export function Information({ path, live }) {
  const Component = information[path]
  return <Component live={live} />
}

export function ReferenceSummary({ rules, children }) {
  const { funding } = useFoundation()
  const entries = rules
    ? funding
      ? [
          [funding.proposal_due, funding.proposal_text],
          [funding.annual_due, funding.annual_text],
          [funding.interim_due, funding.interim_text],
        ]
      : []
    : [
        ['1947', 'Erste Missionare der Missouri-Synode kommen aus den USA nach Zentralamerika.'],
        [
          '1968',
          'Der Rat lutherischer Kirchen in Zentralamerika und Panama entsteht. In den folgenden Jahrzehnten gründen sich eigenständige Kirchen.',
        ],
        [
          '1991',
          'Die Kirchen in Costa Rica, El Salvador, Honduras und Nicaragua bilden die CILCA.',
        ],
        [
          '1995',
          'Die Gemeinschaft schließt einen Partnerschaftsvertrag mit der Evangelisch-Lutherischen Kirche in Bayern.',
        ],
        ['2022', 'Die lutherisch-augustinische Kirche Guatemalas tritt der CILCA bei.'],
      ]
  return (
    <>
      <p className="reference-lead">
        {rules
          ? 'Die Partnerkirchen schlagen Bewerberinnen und Bewerber vor, zahlen die Stipendien aus und dokumentieren die Verwendung der Mittel. Stiftung, Kirche und geförderte Person halten ihre Verpflichtungen in einer Vereinbarung fest.'
          : 'In der CILCA arbeiten die lutherischen Kirchen Zentralamerikas über Landesgrenzen hinweg zusammen. Die Partnerschaft mit Bayern verbindet Gemeinden, Dekanate und gemeinsame Bildungsprojekte.'}
      </p>
      <div className="steps">
        {entries.map(([label, copy]) => (
          <div key={label}>
            <b>{label}</b>
            <p>{copy}</p>
          </div>
        ))}
      </div>
      <details className="original">
        <summary>
          {rules
            ? 'Vollständige Vergabeordnung mit Dokumenten und Fristen'
            : 'Chronik und Beitrag von Wolfgang Döbrich'}
        </summary>
        {children}
      </details>
    </>
  )
}
