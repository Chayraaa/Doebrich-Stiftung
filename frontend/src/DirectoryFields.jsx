import { startTransition, useState, useEffect } from 'react'
import { AnimatePresence } from 'motion/react'
import { Link } from 'react-router-dom'
import { Church, GraduationCap, ImagePlus } from 'lucide-react'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { can, t, language } from './core'
import { ErrorText, Field } from './ui'
import { MediaPicker } from './MediaPicker'
import { uploadCover, useFileDrop } from './mediaUpload'

export function DirectoryIcon({ row, user }) {
  const id = row.logo_id ?? row.profile_picture_id
  const Icon = row.first_name ? GraduationCap : Church
  return (
    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--side)] text-[var(--muted)]">
      {id && can(user, 'media.read') ? (
        <img
          loading="lazy"
          alt=""
          className="size-full object-contain"
          src={'/api/media/' + id + '/preview'}
        />
      ) : (
        <Icon />
      )}
    </span>
  )
}

export function Period({ row }) {
  const format = (value) => new Date(value + 'T00:00:00').toLocaleDateString(language)
  const start = row.scholarship_start ? format(row.scholarship_start) : row.scholarship_start_year
  const end = row.scholarship_end ? format(row.scholarship_end) : row.scholarship_end_year
  const period =
    start && end
      ? start === end
        ? start
        : start + ' – ' + end
      : start
        ? t('Ab ', 'From ') + start
        : end
          ? t('Bis ', 'Until ') + end
          : null
  return [row.is_former ? t('Ehemalig', 'Former') : t('Aktuell', 'Current'), period]
    .filter(Boolean)
    .join(' · ')
}

function ScholarshipDate({ record, field, label, editable }) {
  const [yearOnly, toggle] = useState(!record[field] && Boolean(record[field + '_year']))
  const [date, setDate] = useState(record[field] || '')
  const [year, setYear] = useState(record[field + '_year'] || '')
  return (
    <div className="grid gap-2 min-w-0">
      <Field
        label={label}
        type={yearOnly ? 'number' : 'date'}
        min={yearOnly ? 1 : undefined}
        max={yearOnly ? 9999 : undefined}
        name={yearOnly ? field + '_year' : field}
        required={false}
        step={1}
        placeholder={yearOnly ? t('Jahr', 'Year') : undefined}
        value={yearOnly ? year : date}
        onChange={(e) => (yearOnly ? setYear(e.target.value) : setDate(e.target.value))}
        disabled={!editable}
      />
      {editable && (
        <label className="check">
          <input
            type="checkbox"
            checked={yearOnly}
            onChange={(e) => {
              if (e.target.checked && date) setYear(date.slice(0, 4))
              toggle(e.target.checked)
            }}
          />
          {t('Nur Jahr', 'Year only')}
        </label>
      )}
    </div>
  )
}

export default function DirectoryFields({ record, recipient, user, countries, editable, setDisabled }) {
  const [country, choose] = useState(record.country_id)
  const [container, setContainer] = useState(null)
  const field = recipient ? 'profile_picture_id' : 'logo_id'
  const [image, setImage] = useState(record[field] ?? null)
  const [picker, show] = useState(false)
  const label = recipient ? t('Profilbild', 'Profile picture') : 'Logo'
  const drop = useFileDrop(editable && can(user, 'media.create'), async (files) =>
    setImage((await uploadCover(files)).id),
  )
  useEffect(() => setDisabled(!country || drop.busy), [country, drop.busy, setDisabled])
  const options = countries.data?.items || []
  const selectCountry = editable && can(user, 'countries.read')
  return (
    <>
      {recipient ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('Vorname', 'First name')}
            name="first_name"
            maxLength={255}
            defaultValue={record.first_name}
            disabled={!editable}
          />
          <Field
            label={t('Nachname', 'Last name')}
            name="last_name"
            required={false}
            maxLength={255}
            defaultValue={record.last_name}
            disabled={!editable}
          />
        </div>
      ) : (
        <>
          <Field
            label="Name"
            name="name"
            maxLength={255}
            defaultValue={record.name}
            disabled={!editable}
          />
          <Field
            label={t('Kürzel', 'Abbreviation')}
            name="abbreviation"
            maxLength={50}
            required={false}
            defaultValue={record.abbreviation || ''}
            disabled={!editable}
          />
        </>
      )}
      {selectCountry ? (
        <div className="grid gap-2" ref={setContainer}>
          <span>{t('Land', 'Country')}</span>
          <ErrorText error={countries.error} />
          {options.length ? (
            <Select
              label={t('Land', 'Country')}
              container={container}
              required
              value={country}
              onChange={(v) => choose(Number(v))}
              placeholder={t('Land auswählen', 'Choose country')}
              options={options.map((c) => [c.id, c.name])}
            />
          ) : (
            !countries.error && (
              <small>
                {t('Es sind noch keine Länder angelegt.', 'No countries have been added yet.')}{' '}
                {can(user, 'countries.create') && (
                  <Link className="text-[var(--accent)] underline" to="/countries">
                    {t('Länder verwalten', 'Manage countries')}
                  </Link>
                )}
              </small>
            )
          )}
          {country && <input type="hidden" name="country_id" value={country} />}
        </div>
      ) : record.id ? (
        <Field label={t('Land', 'Country')} disabled defaultValue={record.country_name || '—'} />
      ) : (
        <small>
          {t(
            'Für die Länderauswahl fehlt das Leserecht für Länder.',
            'Country read access is required to select a country.',
          )}
        </small>
      )}
      {recipient && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <ScholarshipDate
              record={record}
              field="scholarship_start"
              label={t('Förderbeginn', 'Start date')}
              editable={editable}
            />
            <ScholarshipDate
              record={record}
              field="scholarship_end"
              label={t('Förderende (optional)', 'End date (optional)')}
              editable={editable}
            />
          </div>
          <label className="check">
            <input
              type="checkbox"
              name="is_former"
              defaultChecked={record.is_former}
              disabled={!editable}
            />
            {t('Ehemaliger Stipendiat / ehemalige Stipendiatin', 'Former scholarship recipient')}
          </label>
        </>
      )}
      {can(user, 'media.read') && (
        <div className="grid gap-2">
          <span>{label}</span>
          <div className="row rounded-xl border border-dashed p-3" {...drop.props}>
            {image ? (
              <img
                className="size-16 rounded-lg object-contain"
                alt={label}
                src={'/api/media/' + image + '/preview'}
              />
            ) : (
              <small>{t('Kein Bild', 'No image')}</small>
            )}
            {editable && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={drop.busy}
                  onClick={() => startTransition(() => show(true))}
                >
                  <ImagePlus />
                  {t('Bild auswählen', 'Choose image')}
                </Button>
                {image && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={drop.busy}
                    onClick={() => setImage(null)}
                  >
                    {t('Entfernen', 'Remove')}
                  </Button>
                )}
                {can(user, 'media.create') && (
                  <small>
                    {drop.busy
                      ? t('Wird hochgeladen …', 'Uploading…')
                      : t('Oder Bild hier ablegen', 'Or drop an image here')}
                  </small>
                )}
                {image !== (record[field] ?? null) && (
                  <input type="hidden" name={field} value={image ?? ''} />
                )}
              </>
            )}
          </div>
          <ErrorText error={drop.error} />
          <AnimatePresence>
            {picker && (
              <MediaPicker
                user={user}
                images
                close={() => show(false)}
                pick={(m) => {
                  setImage(m.id)
                  show(false)
                }}
              />
            )}
          </AnimatePresence>
        </div>
      )}
    </>
  )
}
