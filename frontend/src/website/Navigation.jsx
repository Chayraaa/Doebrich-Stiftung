import { useFoundation } from './foundation'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, ChevronDown, Heart, Menu, Search, X, LockKeyhole } from 'lucide-react'

function useNavigation() {
  const { funding, site_settings: site } = useFoundation()
  return [
    [
      'Die Stiftung',
      'die-stiftung',
      [
        ['Über uns', 'die-stiftung'],
        ['Vorstand und Beirat', 'die-stiftung/gremien'],
        ['Transparenz', 'transparenz'],
        ['Stiftungsleben', 'die-stiftung/stiftungsleben'],
        ['Kontakt', 'datenschutz/kontakt'],
      ],
    ],
    [
      'Stipendien',
      'stipendiatinnen',
      [
        ['Auswahl und Förderung', 'stipendiatinnen'],
        ['Geförderte Personen', 'profile'],
        [
          'Vergabeordnung',
          funding?.rules_path || 'die-stiftung/stiftungszweck/vergabeordnung-2023',
        ],
      ],
    ],
    [
      'Partnerkirchen',
      'partnerkirchen',
      [
        ['Zusammenarbeit', 'partnerkirchen'],
        ['Kirchen vor Ort', 'kirchen'],
        ['Reiseberichte', 'partnerkirchen/reiseberichte'],
      ],
    ],
    [
      'Veröffentlichungen',
      'veroeffentlichungen',
      [
        ['Alle Veröffentlichungen', 'veroeffentlichungen'],
        ['Revista', 'revista'],
        ['Jahresberichte', 'die-stiftung/jahresberichte'],
        ['Reiseberichte', 'partnerkirchen/reiseberichte'],
        ['Downloads', site?.downloads_path || 'download'],
      ],
    ],
    ['Aktuelles', 'aktuelles'],
  ]
}

function Logo() {
  return (
    <Link className="web-logo" to="/">
      <img src="/stiftung.png" alt="Döbrich-Stiftung für Jugendliche in Zentralamerika" />
    </Link>
  )
}
export function Header({ languages, language, choice, onLanguage }) {
  const groups = useNavigation()
  const [open, set] = useState('')
  const [mobile, show] = useState(false)
  const ref = useRef(null)
  const location = useLocation()
  useEffect(() => {
    const close = () => {
      set('')
      show(false)
    }
    close()
    function outside(e) {
      if (!ref.current?.contains(e.target)) close()
    }
    function escape(e) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [location])
  return (
    <div className="web-top web-wrap" ref={ref}>
      <Logo />
      <nav className={mobile ? 'web-nav visible' : 'web-nav'} aria-label="Hauptnavigation">
        {groups.map(([label, slug, links]) =>
          links ? (
            <div className="web-group" key={slug}>
              <button onClick={() => set(open === slug ? '' : slug)} aria-expanded={open === slug}>
                {label}
                <ChevronDown />
              </button>
              {open === slug && (
                <div className="web-menu">
                  {links?.map(([name, path]) => (
                    <Link
                      key={path}
                      reloadDocument={path.startsWith('/media/')}
                      to={path.startsWith('/') ? path : '/de/' + path}
                    >
                      {name}
                      <ArrowRight />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <Link key={slug} to={'/de/' + slug}>
              {label}
            </Link>
          ),
        )}
        {mobile && <Link to="/login">Intern</Link>}
      </nav>
      <div className="web-actions">
        {languages.length > 1 && (
          <div className="web-language web-group">
            <button
              type="button"
              aria-label="Sprache der Beiträge"
              aria-expanded={open === 'language'}
              onClick={() => {
                show(false)
                set(open === 'language' ? '' : 'language')
              }}
            >
              {language.toUpperCase()}
              <ChevronDown />
            </button>
            {open === 'language' && (
              <div className="language-menu">
                <strong>Sprache der Beiträge</strong>
                {[{ code: '', native_name: 'Browsersprache' }, ...languages].map(
                  ({ code, native_name }) => (
                    <button
                      type="button"
                      key={code}
                      lang={code || 'de'}
                      aria-pressed={choice === code}
                      onClick={() => {
                        onLanguage(code)
                        set('')
                      }}
                    >
                      {native_name}
                      {code === language && <span aria-hidden="true">✓</span>}
                    </button>
                  ),
                )}
                <small>Fehlende Übersetzungen erscheinen auf Deutsch.</small>
              </div>
            )}
          </div>
        )}

        <Link to="/de/suche" aria-label="Suche" className="web-search">
          <Search />
        </Link>
        <Link to="/de/spenden" className="web-donate">
          <Heart />
          Spenden
        </Link>
        <button
          className="web-toggle"
          aria-expanded={mobile}
          aria-label="Menü"
          onClick={() => {
            set('')
            show(!mobile)
          }}
        >
          {mobile ? <X /> : <Menu />}
        </button>
      </div>
    </div>
  )
}
export function Footer() {
  const groups = useNavigation()
  const { foundation } = useFoundation()
  return (
    <footer className="web-footer">
      <div className="web-wrap">
        <div className="web-footgrid">
          <Logo />
          {groups.slice(0, 4).map(([label, slug, links]) => (
            <div key={slug}>
              <Link to={'/de/' + slug}>
                <strong>{label}</strong>
              </Link>
              {links?.map(([name, path]) => (
                <Link
                  key={path}
                  reloadDocument={path.startsWith('/media/')}
                  to={path.startsWith('/') ? path : '/de/' + path}
                >
                  {name}
                </Link>
              ))}
            </div>
          ))}
        </div>
        <div className="web-legal">
          <span>© {foundation?.short_name || 'Döbrich-Stiftung'}</span>
          <Link to="/de/datenschutz/kontakt">Kontakt</Link>
          <Link to="/de/datenschutz/impressum">Impressum</Link>
          <Link to="/de/datenschutz">Datenschutz</Link>
          <Link to="/de/datenschutz/sitemap">Sitemap</Link>
          <a href="/login">
            <LockKeyhole />
            Intern
          </a>
        </div>
      </div>
    </footer>
  )
}
