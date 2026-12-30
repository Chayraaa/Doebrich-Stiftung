import { useFoundation } from './foundation'
export default function Contact() {
  const { foundation: r } = useFoundation()
  if (!r) return null
  return (
    <div className="web-prose">
      <p>
        {r.name}
        <br />
        {r.contact}
        <br />
        {r.street}
        <br />
        {r.postcode} {r.city}
      </p>
      <p>
        <a href={'tel:' + r.phone.replace(/[^+0-9]/g, '')}>{r.phone}</a>
        <br />
        <a href={'mailto:' + r.email}>{r.email}</a>
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.target)
          window.location.href =
            'mailto:' +
            r.email +
            '?subject=' +
            encodeURIComponent(data.get('subject')) +
            '&body=' +
            encodeURIComponent(data.get('message'))
        }}
      >
        <label>
          Betreff
          <input name="subject" required />
        </label>
        <label>
          Nachricht
          <textarea name="message" rows={6} required />
        </label>
        <button>Im E-Mail-Programm öffnen</button>
      </form>
    </div>
  )
}
