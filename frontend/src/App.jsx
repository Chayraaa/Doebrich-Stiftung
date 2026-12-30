import { Suspense, useDeferredValue } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import EditorRoute from './EditorRoute'
import { useAsk } from './dialogs'
import { LocaleContext, language, setLanguage } from './core'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import { useEffect, useState, useCallback } from 'react'
import {
  Globe,
  Languages,
  Files,
  FolderOpen,
  Newspaper,
  MapPin,
  CalendarDays,
  BookOpen,
  Church,
  GraduationCap,
  FileText,
  BookMarked,
  Landmark,
  Users,
  ShieldCheck,
  History,
  Menu,
  LogOut,
  Sun,
  Moon,
  X,
} from 'lucide-react'
import { api, can, form, groups, name, t, types, useTask } from './core'
import { ErrorText, Field, Submit } from './ui'
import { Account, UsersPage } from './People'
import Roles from './Roles'
import { lazy } from 'react'
import Audit from './Audit'
import Publications from './Publications'
const FoundationAdmin = lazy(() => import('./Foundation'))
const Reference = lazy(() => import('./Reference'))
const Explorer = lazy(() => import('./Explorer'))
const icons = {
  all: Files,
  explorer: FolderOpen,
  news: Newspaper,
  foundation_news: Landmark,
  travel_report: MapPin,
  yearly_report: BookOpen,
  event: CalendarDays,
  revista: BookMarked,
  page: FileText,
  church_information: Church,
  scholarship_profile: GraduationCap,
  users: Users,
  roles: ShieldCheck,
  churches: Church,
  scholarship_recipients: GraduationCap,
  donations: Landmark,
  funding: Users,
  site_settings: Globe,
  foundation: ShieldCheck,
  mandates: Users,
  transparency: FileText,
  countries: Globe,
  languages: Languages,
  audit: History,
}
function Brand() {
  return (
    <a
      href="/"
      className="brand-link"
      aria-label={t('Zur öffentlichen Website', 'Go to public website')}
    >
      <img className="brand light-brand" src="/stiftung.png" alt="Döbrich-Stiftung" />
      <img className="brand dark-brand" src="/stiftung-dark.svg" alt="Döbrich-Stiftung" />
    </a>
  )
}
// Wait for the new route's query subscriptions before removing the previous route's data.
function ClearPreviousPage({ client }) {
  useEffect(() => {
    const timer = setTimeout(
      () => client.removeQueries({ type: 'inactive', fetchStatus: 'idle' }),
      0,
    )
    return () => clearTimeout(timer)
  }, [client])
  return null
}
export default function App() {
  const labels = {
    all: t('Alle Inhalte', 'All content'),
    ...groups,
    account: t('Mein Konto', 'My account'),
  }
  const [locale, setLocale] = useState(language)
  const ask = useAsk(),
    go = useNavigate(),
    location = useLocation()
  const parts = location.pathname.split('/'),
    page =
      parts[1] === 'content'
        ? parts[2] || 'all'
        : parts[1] === 'editor'
          ? 'all'
          : parts[1] === 'new'
            ? parts[2]
            : parts[1]?.replaceAll('-', '_')
  const [user, set] = useState(),
    [message, notify] = useState(''),
    [open, toggle] = useState(false)
  // Keep the previous screen mounted until the destination can render.
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      }),
  )
  const displayed = useDeferredValue(location)
  const scope = displayed.pathname
    .replace(/^\/roles\/[^/]+$/, '/roles')
    .replace(/^(\/editor\/\d+)\/[^/]+$/, '$1')
  useEffect(() => {
    if (!user) client.clear()
  }, [client, user])
  const [dark, theme] = useState(() =>
    localStorage.theme
      ? localStorage.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches,
  )
  const { run, busy, error, clear } = useTask()
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  const out = useCallback(
    (msg = '') => {
      go('/login', { replace: true })
      set(null)
      notify(msg)
      toggle(false)
    },
    [go],
  )
  useEffect(() => {
    let active = true
    api('auth/me')
      .then((u) => {
        if (active) set(u)
      })
      .catch((e) => {
        if (active && e.status === 401) set(null)
        else if (active) out(e.message)
      })
    function expire() {
      out(t('Sitzung abgelaufen.', 'Session expired.'))
    }
    window.addEventListener('expired', expire)
    return () => {
      active = false
      window.removeEventListener('expired', expire)
    }
  }, [out])
  const switcher = (
    <div className="preferences flex items-center gap-1 text-foreground">
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        aria-label={t('Oberflächensprache', 'Interface language')}
        value={locale}
        onValueChange={(value) => {
          if (!value) return
          setLanguage(value)
          setLocale(value)
        }}
      >
        {['de', 'en'].map((code) => (
          <ToggleGroupItem
            key={code}
            value={code}
            lang={code}
            title={code === 'de' ? 'Deutsch' : 'English'}
            className="px-2 text-xs font-semibold data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
          >
            {code.toUpperCase()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        variant="ghost"
        size="icon"
        title={dark ? t('Helles Design', 'Light mode') : t('Dunkles Design', 'Dark mode')}
        onClick={() => {
          localStorage.theme = dark ? 'light' : 'dark'
          theme(!dark)
        }}
      >
        {dark ? <Sun /> : <Moon />}
      </Button>
    </div>
  )
  if (user === undefined) return null
  if (!user)
    return (
      <main className="login">
        <section>
          {switcher}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const values = form(e)
              notify('')
              run(async () => set((await api('auth/login', 'POST', values)).user))
            }}
          >
            <Brand />
            <h1>{t('Anmelden', 'Sign in')}</h1>
            {message && <p role="status">{message}</p>}
            <Field label={t('Benutzername', 'Username')} autoComplete="username" name="username" />
            <Field
              label={t('Passwort', 'Password')}
              name="password"
              autoComplete="current-password"
              type="password"
            />
            <ErrorText error={error} />
            <Submit busy={busy}>{t('Anmelden', 'Sign in')}</Submit>
          </form>
        </section>
      </main>
    )
  const allowed = (p) => can(user, p)
  const editorial = Object.keys(types).filter((k) => allowed(k + '.read') || allowed(k + '.create'))
  const foundation = [
    'foundation',
    'mandates',
    'transparency',
    'donations',
    'funding',
    'site_settings',
  ].filter((k) => can(user, k + '.read'))
  const reference = ['churches', 'scholarship_recipients', 'countries', 'languages'].filter((k) =>
    allowed(k + '.read'),
  )
  const manage = [
    ...(allowed('explorer.read') ? ['explorer'] : []),
    ...(user.can_list_users || allowed('users.create') ? ['users'] : []),
    ...(allowed('roles.read') ? ['roles'] : []),
    ...(allowed('audit.read') ? ['audit'] : []),
  ]
  const current =
    user.must_change_password || (!editorial.length && page === 'all') ? 'account' : page
  function navigate(k) {
    clear()
    go(
      k === 'all'
        ? '/content'
        : Object.hasOwn(types, k)
          ? '/content/' + k
          : '/' + k.replaceAll('_', '-'),
    )
    toggle(false)
    window.scrollTo(0, 0)
  }
  function link(k) {
    const Icon = icons[k]
    return (
      <button key={k} aria-current={current === k ? 'page' : undefined} onClick={() => navigate(k)}>
        <Icon />
        {labels[k]}
      </button>
    )
  }
  function nav(title, items) {
    return (
      items.length > 0 && (
        <nav>
          <h3>{title}</h3>
          {items.map(link)}
        </nav>
      )
    )
  }
  return (
    <div className="shell">
      <div className="mobile">
        <button className="icon" aria-label="Menu" onClick={() => toggle(true)}>
          <Menu />
        </button>
        <Brand />
        {switcher}
      </div>
      {open && (
        <button
          className="scrim"
          aria-label={t('Schließen', 'Close')}
          onClick={() => toggle(false)}
        />
      )}
      <aside className={open ? 'open' : ''}>
        <header>
          <Brand />
          <button
            className="mobile icon"
            onClick={() => toggle(false)}
            aria-label={t('Schließen', 'Close')}
          >
            <X />
          </button>
        </header>
        {!user.must_change_password && (
          <div className="navigation">
            {nav(t('Inhalte', 'Content'), editorial.length ? ['all', ...editorial] : [])}
            {nav(t('Stiftung', 'Foundation'), foundation)}
            {nav(t('Stammdaten', 'Reference data'), reference)}
            {nav(t('Verwaltung', 'Administration'), manage)}
          </div>
        )}
        <div className="bottom">
          <button
            className="profile"
            aria-current={current === 'account' ? 'page' : undefined}
            onClick={() => navigate('account')}
          >
            <b>
              {user.first_name[0]}
              {user.last_name[0]}
            </b>
            <span>
              {name(user)}
              <small>{labels.account}</small>
            </span>
          </button>
          <div className="row">
            {switcher}
            <button
              className="icon"
              disabled={busy}
              onClick={async () => {
                if (
                  !window.editorDirty ||
                  (await ask(
                    t('Änderungen verwerfen und abmelden?', 'Discard changes and sign out?'),
                  ))
                )
                  run(async () => {
                    await api('auth/logout', 'POST')
                    out()
                  })
              }}
            >
              <LogOut />
              {t('Abmelden', 'Sign out')}
            </button>
          </div>
        </div>
      </aside>
      <Suspense fallback={null}>
        <LocaleContext.Provider value={locale}>
          <QueryClientProvider client={client}>
            <main className="area" key={scope}>
              <ClearPreviousPage client={client} />
              <ErrorText error={error} />
              <Routes location={displayed}>
                <Route path="/account" element={<Account user={user} out={out} />} />
                {!user.must_change_password && (
                  <>
                    {foundation.map((kind) => (
                      <Route
                        key={kind}
                        path={'/' + kind.replaceAll('_', '-')}
                        element={<FoundationAdmin key={kind} kind={kind} user={user} />}
                      />
                    ))}
                    {reference.map((kind) => (
                      <Route
                        key={kind}
                        path={'/' + kind.replaceAll('_', '-')}
                        element={<Reference key={kind} kind={kind} user={user} />}
                      />
                    ))}
                    {manage.includes('explorer') && (
                      <Route path="/explorer/:folderId?" element={<Explorer user={user} />} />
                    )}
                    {manage.includes('users') && (
                      <Route path="/users" element={<UsersPage user={user} setUser={set} />} />
                    )}
                    {manage.includes('roles') && (
                      <Route path="/roles/:roleId?" element={<Roles user={user} />} />
                    )}
                    {manage.includes('audit') && <Route path="/audit" element={<Audit />} />}
                    {editorial.length > 0 && (
                      <>
                        <Route
                          path="/content"
                          element={<Publications user={user} kind="" title={labels.all} />}
                        />
                        {editorial.map((k) => (
                          <Route
                            key={k}
                            path={'/content/' + k}
                            element={<Publications user={user} kind={k} title={labels[k]} />}
                          />
                        ))}
                        <Route path="/new/:kind/:code" element={<EditorRoute user={user} />} />
                        <Route path="/editor/:id/:code" element={<EditorRoute user={user} />} />
                      </>
                    )}
                  </>
                )}
                <Route
                  path="*"
                  element={
                    <Navigate
                      to={!user.must_change_password && editorial.length ? '/content' : '/account'}
                      replace
                    />
                  }
                />
              </Routes>
            </main>
          </QueryClientProvider>
        </LocaleContext.Provider>
      </Suspense>
    </div>
  )
}
