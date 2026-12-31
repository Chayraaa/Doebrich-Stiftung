import { useFoundation } from './foundation'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowLeft, MapPin, MoveRight, BookOpen } from 'lucide-react'
import { Thumbnail } from './Cards'
import { newsLabel, sections, types } from './catalog'

const slides = [
  [71, 'Guatemala', 'Sortieren der Kaffeekirschen'],
  [41, 'Guatemala', 'Frauen auf dem Heimweg mit frischem Grün'],
  [8, 'El Salvador', 'Musiker mit Gitarren und Akkordeon'],
  [7, 'Nicaragua', 'Unterwegs mit dem Bus'],
  [3, 'Costa Rica', 'Verarbeitung von Bananen'],
  [10, 'Guatemala', 'Arbeit am Feld'],
  [2, 'El Salvador', 'Eisverkauf auf der Straße'],
  [9, 'Nicaragua', 'Bunte Taschen am Marktstand'],
  [6, 'Costa Rica', 'Verkauf von Avocados'],
  [5, 'El Salvador', 'Ein Mädchen und eine helfende Hand'],
  [4, 'Honduras', 'Ein Junge auf einer Mülldeponie'],
  [1, 'Stiftungsleben', 'Mitglieder der Stiftung'],
]
const photo = (n) => '/stiftung/slide' + n + '.jpg'
function Hero() {
  const [index, set] = useState(0)
  const [id, place, alt] = slides[index]
  const change = (step) => set((index + step + slides.length) % slides.length)
  return (
    <section className="web-hero" aria-label="Bilder der Stiftung">
      <img key={id} src={photo(id)} alt={alt} fetchPriority="high" />
      <div className="web-intro">
        <h1>
          Stipendien für
          <br />
          Jugendliche in
          <br />
          Zentralamerika
        </h1>
        <Link to="/de/die-stiftung">
          Über die Stiftung <ArrowRight />
        </Link>
      </div>
      <div className="web-controls">
        <span aria-live="polite">
          <MapPin />
          {place}
        </span>
        <button aria-label="Vorheriges Bild" onClick={() => change(-1)}>
          <ArrowLeft />
        </button>
        <button aria-label="Nächstes Bild" onClick={() => change(1)}>
          <ArrowRight />
        </button>
      </div>
    </section>
  )
}

function Publications({ live }) {
  const issues = live
    .filter((p) => p.type === 'revista' && p.pdf_id)
    .sort((a, b) => b.details.issue_number - a.details.issue_number)
    .slice(0, 3)
  const year = live
    .filter((p) => p.type === 'yearly_report' && p.year)
    .sort((a, b) => b.year - a.year)[0]?.year
  const trip = live
    .filter((p) => p.type === 'travel_report' && p.cover_id)
    .sort((a, b) => b.year - a.year)[0]
  const travelPhoto = <img className="archive-trip" loading="lazy" src={photo(7)} alt="" />
  return (
    <div className="web-pubs">
      {[
        [
          'revista',
          'Das Informationsblatt der Stiftung',
          issues.length ? (
            issues.map((p) => <Thumbnail key={p.id} id={p.pdf_id} fallback={<BookOpen />} />)
          ) : (
            <BookOpen />
          ),
        ],
        [
          'yearly_report',
          'Stiftungsarbeit und Finanzen',
          <>
            <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice">
              {Array.from({ length: 22 }, (_, i) => (
                <path
                  key={i}
                  d={`M-20 ${70 + i * 9} C110 ${-80 + i * 9} 220 ${330 - i * 3} 430 ${20 + i * 9}`}
                />
              ))}
            </svg>
            <b>{year || 'Berichte'}</b>
          </>,
        ],
        [
          'travel_report',
          'Besuche bei den Partnerkirchen',
          <Thumbnail key="trip" id={trip?.cover_id} fallback={travelPhoto} />,
        ],
      ].map(([kind, description, art]) => (
        <Link key={kind} to={'/de/' + sections[kind]}>
          <div className={'pub-art ' + kind} aria-hidden="true">
            {art}
          </div>
          <h3>
            {types[kind]}
            <ArrowRight />
          </h3>
          <span>{description}</span>
        </Link>
      ))}
    </div>
  )
}

function Story({ item }) {
  const { path, details, title, date } = item
  const cover = /^Revista/i.test(title)
  const src = details?.thumbnail_id ? '/media/' + details.thumbnail_id + '/thumbnail' : null
  return (
    <Link className="web-story" to={'/de/' + path}>
      <div className={'web-photo' + (cover ? ' paper' : '')}>
        {src && <img loading="lazy" src={src} alt="" />}
      </div>
      <div className="web-meta">
        <span>{newsLabel(item)}</span>
        {date}
      </div>
      <h3>{title}</h3>
    </Link>
  )
}
export default function Home({ news, live = [] }) {
  const { foundation } = useFoundation()
  const featured = news.slice(0, 3)
  return (
    <>
      <Hero />
      <section className="web-section">
        <div className="web-section-title">
          <h2>Aktuelles</h2>
          <Link to="/de/aktuelles">
            Alle Neuigkeiten <MoveRight />
          </Link>
        </div>
        <div className="web-stories">
          {featured.map((n) => (
            <Story item={n} key={n.path} />
          ))}
        </div>
      </section>
      <section className="web-about">
        <div>
          <h2>Wer wird gefördert?</h2>
          <p>
            Die Geförderten erzählen von ihrem Schulalltag, ihrer Ausbildung und dem Engagement in
            ihren Gemeinden.
          </p>
          <Link to="/de/profile">
            Zu den Profilen <ArrowRight />
          </Link>
        </div>
        <div>
          <h2>Die Stipendien</h2>
          <p>
            Seit {foundation?.founded.slice(0, 4) || '2004'} fördert die{' '}
            {foundation?.short_name || 'Döbrich-Stiftung'} junge Menschen in Zentralamerika bei
            ihrer Schulbildung, Berufsausbildung und ihrem Studium. Die lutherischen Partnerkirchen
            vor Ort schlagen die Jugendlichen vor und begleiten sie während ihrer Ausbildung.
          </p>
          <Link to="/de/stipendiatinnen">
            Auswahl und Förderung <ArrowRight />
          </Link>
        </div>
      </section>
      <section className="web-section">
        <div className="web-section-title">
          <h2>Veröffentlichungen</h2>
          <Link to="/de/veroeffentlichungen">
            Alle ansehen <MoveRight />
          </Link>
        </div>
        <Publications live={live} />
      </section>
    </>
  )
}
