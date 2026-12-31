import { usePages } from './pageOptions'
import Hierarchy from './Hierarchy'
import { WebsiteResource } from './WebsiteResource'
import { supplementPath } from './website/catalog'
import { publicItem, managedPage } from './website/catalog'
import { SearchSelect } from '@/components/ui/search-select'
import { Select } from '@/components/ui/select'
import { useQueryClient } from '@tanstack/react-query'
import { startTransition } from 'react'
import { AnimatePresence } from 'motion/react'
import { useBlocker } from 'react-router-dom'
import { useAsk } from './dialogs'
import { Button } from '@/components/ui/button'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, ArrowLeft, History, MoreHorizontal, ImagePlus } from 'lucide-react'
import { api, actions, can, date, statuses, t, types, useData, useTask } from './core'
import { Dialog, ErrorText, Field, Load, Visibility } from './ui'
import RichText from './RichText'
import { MediaPicker } from './MediaPicker'
import { useFileDrop, uploadCover } from './mediaUpload'
const fields = {
  news: ['thumbnail_id', 'country_ids'],
  foundation_news: ['thumbnail_id'],
  travel_report: ['travel_start', 'travel_end', 'country_ids'],
  yearly_report: ['year'],
  event: ['start_date', 'end_date', 'location', 'thumbnail_id'],
  revista: ['issue_number', 'release_year'],
  page: ['identifier'],
  church_information: ['church_id'],
  scholarship_profile: ['recipient_id', 'church_id'],
}
function localDate(value) {
  if (!value) return ''
  const d = new Date(value)
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
function ExtraPages({ value, set }) {
  const pages = usePages(true)
  const links = value.supplement_links || []
  const label = t('Weitere Seite verlinken', 'Link another page')
  return (
    <>
      {links.map(({ path, title }) => (
        <div key={path} className="grid gap-2">
          <a href={path} target="_blank" rel="noreferrer" className="text-primary break-all">
            {path}
          </a>
          <label>
            {t('Linktext', 'Link text')}
            <input
              required
              maxLength={255}
              value={title}
              onChange={(e) =>
                set({
                  supplement_links: links.map((link) =>
                    link.path === path ? { path, title: e.target.value } : link,
                  ),
                })
              }
            />
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={() => set({ supplement_links: links.filter((l) => l.path !== path) })}
          >
            {t('Entfernen', 'Remove')}
          </Button>
        </div>
      ))}
      {links.length < 50 && (
        <SearchSelect
          label={label}
          placeholder={label}
          value={null}
          showPath
          searchLabel={t('Seite suchen', 'Find page')}
          empty={t('Keine Treffer', 'No matches')}
          options={(pages.data || []).filter(
            ([path]) => path !== value.supplement_page && !links.some((l) => l.path === path),
          )}
          onChange={(path) =>
            set({
              supplement_links: [
                ...links,
                { path, title: pages.data.find((p) => p[0] === path)[1].slice(0, 255) },
              ],
            })
          }
        />
      )}
    </>
  )
}
function Details({ user, type, value, set, options }) {
  const labels = {
    thumbnail_id: t('Vorschaubild', 'Cover image'),
    country_ids: t('Länder', 'Countries'),
    year: t('Berichtsjahr', 'Report year'),
    travel_start: t('Reisebeginn', 'Trip start'),
    travel_end: t('Reiseende', 'Trip end'),
    start_date: t('Beginn', 'Start'),
    end_date: t('Ende', 'End'),
    location: t('Ort', 'Location'),
    issue_number: t('Ausgabe', 'Issue'),
    release_year: t('Erscheinungsjahr', 'Release year'),
    identifier: t('Seitenkennung', 'Page identifier'),
    church_id: t('Kirche', 'Church'),
    recipient_id: t('Geförderte Person', 'Scholarship recipient'),
  }
  const [picker, show] = useState(false)
  const drop = useFileDrop(can(user, 'media.create'), async (files) => {
    const media = await uploadCover(files)
    set({ thumbnail_id: media.id })
  })
  return (
    <div className="fields">
      {fields[type].map((key) => {
        const v = value[key],
          update = (x) => set({ [key]: x }),
          label = labels[key]
        if (key === 'thumbnail_id')
          return can(user, 'media.read') ? (
            <div key={key} className="row cover-drop" {...drop.props}>
              <ErrorText error={drop.error} />
              {drop.busy && <small>{t('Wird hochgeladen …', 'Uploading…')}</small>}
              {v && (
                <>
                  <img className="thumb" src={'/api/media/' + v + '/preview'} alt="" />
                  <Button variant="outline" type="button" onClick={() => update(null)}>
                    {t('Entfernen', 'Remove')}
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                type="button"
                onClick={() => startTransition(() => show(true))}
              >
                <ImagePlus />
                {label}
              </Button>
              <AnimatePresence>
                {picker && (
                  <MediaPicker
                    user={user}
                    images
                    close={() => show(false)}
                    pick={(m) => {
                      update(m.id)
                      show(false)
                    }}
                  />
                )}
              </AnimatePresence>
            </div>
          ) : null
        if (key === 'country_ids')
          return (
            <details key={key}>
              <summary>
                {label} ({v?.length || 0})
              </summary>
              {options.countries?.map((c) => (
                <label key={c.id} className="check">
                  <input
                    type="checkbox"
                    checked={v?.includes(c.id) || false}
                    onChange={(e) =>
                      update(e.target.checked ? [...(v || []), c.id] : v.filter((i) => i !== c.id))
                    }
                  />
                  {c.name}
                </label>
              ))}
            </details>
          )
        if (['church_id', 'recipient_id'].includes(key)) {
          const optional = key === 'church_id' && type === 'scholarship_profile'
          const Choice = key === 'recipient_id' ? SearchSelect : Select
          const rows = options[key === 'church_id' ? 'churches' : 'recipients'] || []
          return (
            <label key={key}>
              {label}
              <Choice
                searchLabel={t('Person suchen', 'Search recipients')}
                empty={t('Keine Person gefunden', 'No matching recipients')}
                label={label}
                required={!optional}
                value={v}
                onChange={(id) => update(id ? +id : null)}
                placeholder={
                  rows.length
                    ? t('Bitte auswählen', 'Choose')
                    : t('Keine Einträge vorhanden', 'No entries available')
                }
                options={[
                  ...(optional ? [['', t('Keine Zuordnung', 'Unassigned')]] : []),
                  ...rows.map((r) => [r.id, r.name]),
                ]}
              />
            </label>
          )
        }
        const number = ['year', 'release_year', 'issue_number'].includes(key),
          dt = key.endsWith('_date'),
          day = key.startsWith('travel_')
        return (
          <Field
            key={key}
            label={label}
            type={number ? 'number' : dt ? 'datetime-local' : day ? 'date' : 'text'}
            min={number ? 1 : undefined}
            max={key.includes('year') ? 9999 : undefined}
            readOnly={key === 'identifier' && managedPage(v)}
            maxLength={key === 'identifier' ? 100 : 255}
            required={number || key === 'identifier' || key === 'start_date'}
            value={dt ? localDate(v) : (v ?? '')}
            onChange={(e) => {
              const x = e.target.value
              update(!x ? null : number ? +x : dt ? new Date(x).toISOString() : x)
            }}
          />
        )
      })}
      {type === 'revista' && (
        <WebsiteResource
          user={user}
          label={t('Zusatzmaterial', 'Supplement')}
          value={supplementPath(value)}
          removable
          onChange={(path) => {
            const pdf = path.startsWith('/media/')
            set({
              supplement_pdf_id: pdf ? Number(path.slice(7)) : null,
              supplement_page: pdf ? null : path || null,
            })
          }}
        />
      )}
      {type === 'revista' && <ExtraPages value={value} set={set} />}
    </div>
  )
}
function Revisions({ path, restore }) {
  const list = useData(path + '/revisions'),
    [id, set] = useState(''),
    item = useData(id ? path + '/revisions/' + id : null)
  return (
    <Load source={list}>
      {id ? (
        <>
          <Button variant="outline" onClick={() => set('')}>
            <ArrowLeft />
            {t('Versionen', 'Revisions')}
          </Button>
          <Load source={item}>
            {item.data && (
              <>
                <h2>{item.data.title}</h2>
                <RichText content={item.data.content} />
                {restore && (
                  <Button size="lg" onClick={() => restore(id)}>
                    {t('Als Entwurf übernehmen', 'Restore to draft')}
                  </Button>
                )}
              </>
            )}
          </Load>
        </>
      ) : (
        list.data?.items.map((r) => (
          <button className="entry" key={r.id} onClick={() => startTransition(() => set(r.id))}>
            <span>
              {r.title}
              <small>
                {date(r.created_at)} · #{r.id}
              </small>
            </span>
            {r.published_at && statuses.published}
          </button>
        ))
      )}
    </Load>
  )
}
export default function Workspace({ initial, languages, user, back, selectLanguage, created }) {
  const [pub, set] = useState(initial),
    code = initial.language
  const client = useQueryClient()
  const [dirty, setDirty] = useState(false)
  const pending = useRef(false)
  const mark = useCallback((value) => {
    pending.current = value
    setDirty(value)
  }, [])
  const blocker = useBlocker(() => pending.current)
  useEffect(() => {
    window.editorDirty = dirty
    function warn(e) {
      e.preventDefault()
      e.returnValue = ''
    }
    if (dirty) window.addEventListener('beforeunload', warn)
    return () => {
      window.editorDirty = false
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
  const existing = pub.translations?.find((l) => l.language_code === code)
  const path = 'publications/' + pub.id
  const base = path + '/translations/' + encodeURIComponent(code)
  const options = useData('editor-options')
  const read = can(user, (pub.permission_type || pub.type) + '.read')
  function done(result, translation, newChild = false) {
    if (!read || !pub.id) {
      mark(false)
      client.invalidateQueries({ queryKey: ['editor-options?scope=hierarchy'] })
      return read
        ? created(result.id, newChild, result.permission_type || pub.permission_type || pub.type)
        : back()
    }
    const next = result || pub
    const translations = next.translations.map((item) =>
      item.language_code === code && translation ? { ...item, ...translation } : item,
    )
    if (translation && !existing) translations.push(translation)
    const updated = { ...next, translations }
    set(updated)
    client.setQueryData([path], { data: updated })
    mark(false)
  }
  return (
    <>
      <header>
        <AnimatePresence>
          {blocker.state === 'blocked' && (
            <Dialog title={t('Änderungen verwerfen?', 'Discard changes?')} close={blocker.reset}>
              <p>
                {t(
                  'Die letzten Änderungen sind noch nicht gespeichert.',
                  'Your latest changes are not saved yet.',
                )}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={blocker.reset}>
                  {t('Weiter bearbeiten', 'Continue editing')}
                </Button>
                <Button variant="destructive" onClick={blocker.proceed}>
                  {t('Verwerfen', 'Discard')}
                </Button>
              </div>
            </Dialog>
          )}
        </AnimatePresence>
        <button className="text" onClick={back}>
          <ArrowLeft />
          {types[pub.type]}
        </button>
        <div className="row">
          {dirty ? <small>{t('Nicht gespeichert', 'Unsaved')}</small> : null}
          {pub.id && <span className={'status ' + pub.status}>{statuses[pub.status]}</span>}
        </div>
      </header>
      <div className="tabs">
        {[
          ...new Set([
            ...languages.map((l) => l.code),
            ...(pub.translations || []).map((l) => l.language_code),
          ]),
        ].map((c) => {
          const row = pub.translations?.find((l) => l.language_code === c)
          return (
            <button
              key={c}
              aria-pressed={c === code}
              disabled={
                !row &&
                !!pub.id &&
                (!can(user, (pub.permission_type || pub.type) + '.update') ||
                  pub.status === 'archived')
              }
              onClick={() => {
                if (code !== c) selectLanguage(c)
              }}
            >
              {!row && pub.id ? '+ ' : ''}
              {languages.find((l) => l.code === c)?.native_name || c}
              {c === code && dirty && (
                <span className="dirty-dot" aria-label={t('Nicht gespeichert', 'Unsaved')}>
                  •
                </span>
              )}
              {row && <Visibility row={row} compact active={languages.some((l) => l.code === c)} />}
            </button>
          )
        })}
      </div>
      <Load source={options}>
        <Document
          key={code}
          {...{
            pub,
            path,
            base,
            code,
            existing,
            user,
            done,
            mark,
            dirty,
            back,
            dirtyBlocked: blocker.state === 'blocked',
          }}
          options={options.data}
        />
      </Load>
    </>
  )
}
function Document(props) {
  const source = useData(props.existing ? props.base : null)
  if (source.error) return <ErrorText error={source.error} />
  return <Edit {...props} row={source.data} />
}
function Edit({
  pub,
  path,
  base,
  code,
  user,
  done,
  mark,
  dirty,
  back,
  options,
  row,
  dirtyBlocked,
}) {
  const client = useQueryClient()
  const [notice, notify] = useState(row?.unversioned_changes ? 'draft' : '')
  const [restoreKey, resetEditor] = useState(0)
  const ask = useAsk()
  const metadata = t('Details', 'Details'),
    save = t('Version speichern', 'Save version'),
    historyLabel = t('Versionen', 'Revisions')
  const { busy, run, error, clear } = useTask()
  const [title, setTitle] = useState(row?.title || ''),
    [content, setContent] = useState(
      row?.content || { type: 'doc', content: [{ type: 'paragraph' }] },
    ),
    [details, setDetails] = useState(pub.details || {}),
    [modal, show] = useState('')
  const allowed = (a) => can(user, (pub.permission_type || pub.type) + '.' + a),
    archive = pub.status === 'archived',
    editable = !archive && allowed(pub.id ? 'update' : 'create')
  const publish = allowed('publish'),
    version = pub.version
  const [textDirty, setTextDirty] = useState(false)
  const [savedDetails, setSavedDetails] = useState(pub.details || {})
  const [detailsVersion, setDetailsVersion] = useState(version)
  const [placement, place] = useState({
    parent_id: pub.parent_id ?? null,
    sort_order: pub.sort_order ?? 0,
  })
  const [savedPlacement, remember] = useState(placement)
  const hierarchy = pub.type === 'page' ? placement : {}
  const changedDetails =
    placement !== savedPlacement || JSON.stringify(details) !== JSON.stringify(savedDetails)
  useEffect(() => mark(textDirty || changedDetails), [textDirty, changedDetails, mark])
  const [translationVersion, setVersion] = useState(row?.version)
  const [saving, savingNow] = useState(false)
  const [autoError, setAutoError] = useState('')
  const latest = useRef(null)
  useEffect(() => {
    if (
      dirtyBlocked ||
      !textDirty ||
      !row ||
      !editable ||
      busy ||
      saving ||
      autoError ||
      !title.trim() ||
      !content
    )
      return
    const token = {}
    latest.current = token
    const id = setTimeout(async () => {
      savingNow(true)
      try {
        const saved = await api(base, 'PATCH', {
          version: translationVersion,
          title: title.trim(),
          content,
          autosave: true,
        })
        setVersion(saved.version)
        if (latest.current === token) {
          setTextDirty(false)
          notify('draft')
        }
        client.setQueryData([base], {
          data: {
            ...row,
            unversioned_changes: true,
            ...saved,
            title: title.trim(),
            content,
          },
        })
      } catch (e) {
        setAutoError(e.message)
      } finally {
        savingNow(false)
      }
    }, 3000)
    return () => clearTimeout(id)
  }, [
    base,
    client,
    busy,
    content,
    textDirty,
    dirtyBlocked,
    editable,
    row,
    saving,
    title,
    translationVersion,
    autoError,
  ])
  function changed() {
    notify('')
    latest.current = null
    mark(true)
    setTextDirty(true)
  }
  const release = {
    version,
    language_code: code,
    translation_version: translationVersion,
  }
  function close() {
    if (!busy) {
      show('')
      clear()
    }
  }
  function applySaved(saved, result, noticeType) {
    client.setQueryData([base], { data: saved })
    client.invalidateQueries({
      queryKey: [base + '/revisions'],
      refetchType: 'none',
    })
    setVersion(saved.version)
    setAutoError('')
    setTextDirty(false)
    show('')
    notify(noticeType)
    done(result, saved)
  }
  function transition(action) {
    run(async () => {
      const result = await api(
        path + '/' + action,
        'POST',
        ['publish', 'unpublish'].includes(action) ? release : { version },
      )
      const summary = result.translations.find((item) => item.language_code === code)
      for (const other of result.translations) {
        if (other.language_code === code) continue
        // A new version number must never be attached to a stale document.
        const key = [path + '/translations/' + encodeURIComponent(other.language_code)]
        if (client.getQueryData(key)?.data?.version !== other.version)
          client.removeQueries({ queryKey: key })
      }
      if (summary)
        applySaved(
          {
            ...row,
            ...summary,
            unversioned_changes: action === 'publish' ? false : row?.unversioned_changes,
          },
          result,
          action === 'publish' ? 'revision' : notice,
        )
      else {
        show('')
        done(result)
      }
      setDetailsVersion(result.version)
    })
  }
  async function remove(translation) {
    if (await ask(t('Endgültig löschen?', 'Delete permanently?')))
      run(async () => {
        await api(translation ? base : path, 'DELETE')
        back()
      })
  }
  function submit(e) {
    e.preventDefault()
    if (saving || !editable || !content || !title.trim()) return
    const newChild = e.nativeEvent.submitter?.name === 'newChild'
    run(async () => {
      const translation = { title: title.trim(), content, language_code: code }
      if (!pub.id)
        return done(
          await api('publications', 'POST', {
            type: pub.type,
            details,
            translation,
            ...hierarchy,
          }),
          null,
          newChild,
        )
      let result
      if (changedDetails) {
        result = await api(path, 'PATCH', {
          type: pub.type,
          version: detailsVersion,
          details,
          ...hierarchy,
        })
        remember(placement)
        setDetailsVersion(result.version)
        setSavedDetails(details)
      }
      const saved = row
        ? await api(base, 'PATCH', {
            version: translationVersion,
            title: translation.title,
            content,
          })
        : await api(path + '/translations', 'POST', translation)
      setTitle(translation.title)
      applySaved(
        { ...row, ...translation, ...saved, unversioned_changes: false },
        result,
        'revision',
      )
    })
  }
  const info = (
    <Details
      user={user}
      type={pub.type}
      value={details}
      set={(patch) => {
        mark(true)
        setDetails((current) => ({ ...current, ...patch }))
      }}
      options={options}
    />
  )
  return (
    <form className="document" onSubmit={submit}>
      <header>
        <div className="row">
          <Button
            type="button"
            variant="outline"
            disabled={!content}
            onClick={() => show('preview')}
          >
            <Eye />
            {t('Vorschau', 'Preview')}
          </Button>
          {row && (
            <Button
              variant="outline"
              type="button"
              onClick={() => startTransition(() => show(historyLabel))}
            >
              <History />
              {historyLabel}
            </Button>
          )}
        </div>
        <div className="row">
          {editable && (
            <Button size="lg" disabled={busy || saving || !content || !title.trim()}>
              {!pub.id ? t('Entwurf erstellen', 'Create draft') : save}
            </Button>
          )}
          {publish && row && !archive && (
            <Button
              variant="outline"
              type="button"
              disabled={busy || dirty}
              onClick={() => show(actions.publish)}
            >
              {actions.publish}
            </Button>
          )}
          {pub.id && (publish || allowed('delete')) && (
            <Button
              variant="outline"
              type="button"
              disabled={dirty}
              title={t('Weitere Aktionen', 'More actions')}
              onClick={() => show('Status')}
            >
              <MoreHorizontal />
            </Button>
          )}
        </div>
      </header>
      {row && editable && (
        <small role="status" className="save-notice">
          {saving
            ? t('Entwurf wird gesichert …', 'Saving draft …')
            : notice === 'draft'
              ? t('Automatisch gesichert · keine neue Version', 'Auto-saved · no new version')
              : notice === 'revision'
                ? t('Version gespeichert', 'Version saved')
                : t(
                    'Titel und Text werden automatisch als Entwurf gesichert.',
                    'Title and text are automatically saved as a draft.',
                  )}
        </small>
      )}
      {!modal && <ErrorText error={error || autoError} />}
      <div className="editor-layout">
        <section className="writing">
          <input
            className="title"
            required
            readOnly={!editable || busy}
            placeholder={t('Titel eingeben', 'Enter title')}
            aria-label={t('Titel', 'Title')}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              changed()
            }}
          />

          {!content ? (
            <p role="alert">
              {t('Dokumentformat nicht unterstützt.', 'Unsupported document format.')}
            </p>
          ) : (
            <div inert={busy}>
              <RichText
                key={restoreKey}
                user={user}
                editable={editable}
                content={content}
                change={(v) => {
                  setContent(v)
                  changed()
                }}
              />
            </div>
          )}
        </section>
        <fieldset disabled={busy} className="editor-details">
          <h3>{metadata}</h3>
          <small>{t('Gilt für alle Sprachen', 'Applies to all languages')}</small>
          {changedDetails && pub.id && (
            <small>
              {t(
                'Details mit „Version speichern“ übernehmen',
                'Use “Save version” to apply details',
              )}
            </small>
          )}
          <fieldset disabled={!editable} className="min-w-0">
            {info}
          </fieldset>
          <Hierarchy
            editable={editable}
            {...{ pub, code, user, placement, place }}
            canSubmit={!saving && !!content && !!title.trim()}
          />
        </fieldset>
      </div>
      <AnimatePresence>{modal && renderDialog()}</AnimatePresence>
    </form>
  )
  function renderDialog() {
    if (modal === 'preview')
      return (
        <Preview
          close={close}
          item={publicItem({
            ...pub,
            details,
            title,
            content,
            excerpt: content.content?.[0]?.content?.map((n) => n.text || '').join(''),
          })}
        />
      )

    return (
      <Dialog title={modal} close={close}>
        <ErrorText error={error} />
        {modal === historyLabel && (
          <Revisions
            path={base}
            restore={
              editable && !dirty
                ? (id) =>
                    run(async () => {
                      const restored = await api(base + '/revisions/' + id + '/restore', 'POST', {
                        version: translationVersion,
                      })
                      setTitle(restored.title)
                      setContent(restored.content)
                      resetEditor((n) => n + 1)
                      applySaved(restored, null, 'revision')
                    })
                : null
            }
          />
        )}
        {modal === actions.publish && (
          <>
            <p>
              {t(
                'Diese Fassung inklusive verknüpfter Medien öffentlich freigeben?',
                'Make this version and its linked media public?',
              )}
            </p>
            <strong>
              {title} · {code.toUpperCase()}
            </strong>
            <Button size="lg" disabled={busy} onClick={() => transition('publish')}>
              {actions.publish}
            </Button>
          </>
        )}
        {modal === 'Status' && (
          <div className="stack">
            {publish && row?.published_revision_id && (
              <Button variant="outline" disabled={busy} onClick={() => transition('unpublish')}>
                {t('Sprache zurückziehen', 'Withdraw language')} · {code.toUpperCase()}
              </Button>
            )}
            {publish && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (
                    archive ||
                    (await ask(
                      t(
                        'Alle Sprachen zurückziehen und archivieren?',
                        'Withdraw all languages and archive?',
                      ),
                    ))
                  )
                    transition(archive ? 'restore' : 'archive')
                }}
              >
                {archive
                  ? t('Als Entwurf wiederherstellen', 'Restore as draft')
                  : t('Alle Sprachen archivieren', 'Archive all languages')}
              </Button>
            )}
            {allowed('delete') &&
              !archive &&
              row &&
              !row.published_revision_id &&
              pub.translations.length > 1 && (
                <button disabled={busy} className="danger" onClick={() => remove(true)}>
                  {t('Sprache löschen', 'Delete language')} · {code}
                </button>
              )}
            {allowed('delete') && pub.status !== 'published' && (
              <button disabled={busy} className="danger" onClick={() => remove(false)}>
                {t('Gesamten Inhalt löschen', 'Delete entire publication')}
              </button>
            )}
          </div>
        )}
      </Dialog>
    )
  }
}

function Preview({ close, item }) {
  const frame = useRef(null)
  const send = useCallback(
    () =>
      frame.current?.contentWindow?.postMessage(
        { type: 'editor-draft', item },
        window.location.origin,
      ),
    [item],
  )
  useEffect(() => {
    function receive(e) {
      if (
        e.origin === window.location.origin &&
        e.source === frame.current?.contentWindow &&
        e.data === 'preview-ready'
      )
        send()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [send])
  return (
    <Dialog title={t('Vorschau', 'Preview')} close={close} className="publication-preview">
      <iframe
        ref={frame}
        onLoad={send}
        src="/preview"
        title={t('Beitragsvorschau', 'Publication preview')}
      />
    </Dialog>
  )
}
