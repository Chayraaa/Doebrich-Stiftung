import { motion, useIsPresent, useReducedMotion } from 'motion/react'
import { Globe2, LockKeyhole } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { createPortal } from 'react-dom'
import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { t } from './core'
export function Dialog({ title, close, children, className }) {
  const ref = useRef(null)
  const present = useIsPresent(),
    reduced = useReducedMotion()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <motion.dialog
      className={className}
      initial={{ opacity: 0, y: reduced ? 0 : 6, scale: reduced ? 1 : 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: reduced ? 0 : 4, scale: reduced ? 1 : 0.99 }}
      transition={{ duration: reduced ? 0 : present ? 0.16 : 0.12, ease: 'easeOut' }}
      data-closing={!present}
      inert={!present}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon" aria-label={t('Schließen', 'Close')} onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </motion.dialog>,
    document.body,
  )
}
export function ErrorText({ error }) {
  return error ? <p role="alert">{error}</p> : null
}
export function Load({ source, children }) {
  return source.error ? <ErrorText error={source.error} /> : source.data ? children : null
}
export function SearchBox({ value, onChange, label = t('Suchen', 'Search') }) {
  return (
    <label className="search">
      <Search />
      <Input
        className="h-11 pl-11"
        aria-label={label}
        type="search"
        maxLength={255}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Pager({ page, setPage, total, size }) {
  const pages = Math.max(1, Math.ceil(total / size))
  return (
    <footer>
      <span>
        {total} {total === 1 ? t('Eintrag', 'entry') : t('Einträge', 'entries')}
      </span>
      <div className="row">
        <Button
          variant="outline"
          size="icon"
          aria-label={t('Zurück', 'Previous')}
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft />
        </Button>
        {t('Seite', 'Page')} {page + 1} {t('von', 'of')} {pages}
        <Button
          variant="outline"
          size="icon"
          aria-label={t('Weiter', 'Next')}
          disabled={page + 1 >= pages}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </footer>
  )
}
export function Field({ label, ...props }) {
  return (
    <Label className="grid gap-2">
      {label}
      <Input className="h-11" required {...props} />
    </Label>
  )
}
export function Submit({ busy, children, disabled = false }) {
  return (
    <Button size="lg" disabled={busy || disabled}>
      {busy ? t('Bitte warten …', 'Please wait …') : children || t('Speichern', 'Save')}
    </Button>
  )
}

export function Visibility({ row, active, compact = false }) {
  const live = !!row?.published_revision_id && active
  const label = live ? t('Öffentlich', 'Public') : t('Nicht öffentlich', 'Not public')
  const Icon = live ? Globe2 : LockKeyhole
  return (
    <span className={'visibility ' + (live ? 'public' : '')} title={label}>
      <Icon aria-hidden="true" />
      {!compact && row.language_code.toUpperCase()}
      <span className={compact ? '' : 'sr-only'}>{label}</span>
    </span>
  )
}
