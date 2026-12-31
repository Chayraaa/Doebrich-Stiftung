import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

function Education() {
  return (
    <svg viewBox="0 0 400 170" aria-hidden="true">
      <circle cx="200" cy="99" r="73" fill="#f3b84b" />
      <path
        d="M90 73 Q150 61 200 93 Q250 61 310 73 L310 153 Q246 145 200 163 Q154 145 90 153Z"
        fill="#74194b"
      />
      <path
        d="M98 65 Q155 58 200 93 Q245 58 302 65 V144 Q247 138 200 158 Q153 138 98 144Z"
        fill="#eaa09d"
      />
      <path d="M110 51 Q163 50 200 89 V156 Q161 128 110 133Z" fill="#fffdf7" />
      <path d="M290 51 Q237 50 200 89 V156 Q239 128 290 133Z" fill="#fff3db" />
      <path
        d="M200 86 Q202 42 225 20 Q232 58 200 86M200 86 Q176 83 165 49 Q196 56 200 86"
        fill="#136865"
      />
      <path
        d="M129 75 Q158 78 182 97 M129 90 Q158 93 182 111 M129 105 Q151 108 164 116 M271 75 Q242 78 218 97 M271 90 Q242 93 218 111 M271 105 Q249 108 236 116"
        fill="none"
        stroke="#cf8276"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}

function Churches() {
  return (
    <svg viewBox="0 0 400 170" aria-hidden="true">
      <circle cx="266" cy="62" r="38" fill="#f7bb57" />
      <path d="M0 94L91 35 196 111 282 91 366 40 400 67V170H0" fill="#89c5b7" />
      <path d="M0 64Q94 78 179 143Q316 86 400 73V170H0" fill="#38958c" />
      <path d="M159 149V83L213 46 267 83V149" fill="#fff6de" />
      <path d="M212 46L268 83V147H242V75" fill="#f3cda9" />
      <path d="M147 87L213 39 278 87H260L213 54 165 87Z" fill="#ad3652" />
      <path d="M131 145V53H174V145" fill="#fff8e9" />
      <path d="M164 53H174V145H164" fill="#f3cda9" />
      <path d="M124 54L152 27 181 54Z" fill="#ad3652" />
      <path d="M152 32V10 M144 17H160" stroke="#18505a" strokeWidth="4" />
      <path
        d="M143 84V72A8 8 0 0 1 159 72V84 M198 148V113A15 15 0 0 1 228 113V148"
        fill="#18505a"
      />
      <path d="M0 115Q136 106 244 156Q335 117 400 109V170H0" fill="#145e63" />
      <path d="M0 166Q180 123 400 150V170H0" fill="#103f50" />
    </svg>
  )
}

function Board() {
  return (
    <svg viewBox="0 0 400 170" aria-hidden="true">
      <path d="M122 146V121A78 49 0 0 1 278 121V146" fill="#f1ac35" />
      <circle cx="200" cy="46" r="28" fill="#f1ac35" />
      <path d="M54 170V148A65 51 0 0 1 184 148V170" fill="#176e74" />
      <circle cx="119" cy="73" r="25" fill="#176e74" />
      <path d="M216 170V148A65 51 0 0 1 346 148V170" fill="#a22267" />
      <circle cx="281" cy="73" r="25" fill="#a22267" />
      <ellipse cx="200" cy="177" rx="112" ry="43" fill="#fffaf0" />
      <path d="M176 145H216L224 162H178Z" fill="#e9d8bd" />
      <path d="M187 151H210 M188 156H212" stroke="#ac8e72" strokeWidth="2" />
    </svg>
  )
}

const topics = [
  [
    'stipendiatinnen',
    'Stipendien',
    Education,
    'Wer gefördert wird und wie die Auswahl vor Ort abläuft.',
  ],
  [
    'partnerkirchen',
    'Partnerkirchen',
    Churches,
    'Die Gemeinden begleiten die Jugendlichen während ihrer Ausbildung.',
  ],
  [
    'die-stiftung/gremien',
    'Vorstand und Beirat',
    Board,
    'Wer über die Förderung entscheidet und die Stiftung ehrenamtlich trägt.',
  ],
]
export default function FoundationTopics() {
  return (
    <div className="topics foundation-topics">
      {topics.map(([path, title, Art, description]) => (
        <Link key={path} to={'/de/' + path}>
          <div>
            <Art />
          </div>
          <h3>
            {title}
            <ArrowRight />
          </h3>
          <p>{description}</p>
        </Link>
      ))}
    </div>
  )
}
