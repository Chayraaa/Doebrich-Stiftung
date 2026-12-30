// Run locally with npm run import:intern. Never export cookies or record the login page.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import process from 'node:process'

const origin = 'https://doebrich-stiftung.de'
const path = '/pages/de/intern.php'
const start = origin + path + '?dir='
const statusPath = join(tmpdir(), 'doebrich-intern-status.json')
const repair = process.argv.includes('--repair')
const review = repair || process.argv.includes('--review')
const report = join(tmpdir(), repair ? 'doebrich-intern-reparatur.txt' : 'doebrich-intern-pruefung.txt')
const reasons = {
  duplicate: 'SHA-256 identisch',
  different: 'Abweichender Inhalt bei gleichem Namen',
  repaired: 'Repariert, geprüft und importiert',
  repair_failed: 'PDF konnte nicht repariert werden',
  repair_skipped: 'Signatur, Verschlüsselung oder Seitenprüfung verhindert Reparatur',
  image: 'Bild mit PDF-Endung',
  office_container: 'ZIP- oder Office-Container mit PDF-Endung',
  conflicts: 'Zielkonflikt',
  case_conflict: 'Abweichende Groß-/Kleinschreibung',
  type_conflict: 'Datei und Ordner unter gleichem Namen',
  missing: 'Ordner fehlt',
  empty: 'Datei ist leer',
  pdf_header: 'PDF-Kennung fehlt am Dateianfang',
  pdf_encrypted: 'PDF ist verschlüsselt',
  pdf_strict: 'PDF nur mit toleranter Prüfung lesbar',
  pdf_empty: 'PDF ohne Seiten',
  pdf_invalid: 'PDF nicht lesbar',
  format: 'Datei entspricht nicht dem erwarteten Format',
  available: 'Jetzt abrufbar und gültig',
  unsupported: 'Ungültiger Name oder nicht erlaubte Endung',
  errors: 'Prüfung fehlgeschlagen',
  large: 'Größenlimit überschritten',
}
const issues = []
function note(parts, reason) {
  if (reason === 'existing') {
    stats.existing++
    return
  }
  stats.reasons ??= {}
  stats.reasons[reason] = (stats.reasons[reason] || 0) + 1
  issues.push([reason, parts.join('/').replace(/[\r\n\t]/g, ' ')])
  writeFileSync(report, '\uFEFF' + issues.slice().sort().map(([code, name]) =>
    (reasons[code] || code) + '\t' + name).join('\r\n'), { mode: 0o600 })
}
const stats = {
  pages: 0,
  folders: 0,
  files: 0,
  existing: 0,
  unsupported: 0,
  large: 0,
  conflicts: 0,
  errors: 0,
  unrecognized: 0,
  failed: {},
}
function failure(reason) {
  stats.errors++
  stats.failed[reason] = (stats.failed[reason] || 0) + 1
}

export async function fetchFile(request, item, limit) {
  let url = item.url
  for (let attempt = 0; attempt < 3; attempt++) {
    let response
    try {
      response = await request.get(url, { maxRedirects: 0, timeout: 120000 })
      const code = response.status()
      const headers = response.headers()
      if (code >= 300 && code < 400 && headers.location) {
        const next = classify(headers.location, url, item.name)
        if (!next || next.folder || attempt === 2) return { error: 'redirect' }
        url = next.url
        continue
      }
      if (!response.ok()) {
        if (attempt === 2 || (code < 500 && code !== 429)) return { error: 'http' + code }
      } else {
        if (/html/i.test(headers['content-type'] || '')) return { error: 'html' }
        const body = await response.body()
        if (body.length > limit) return { large: true }
        if (/^\s*<(?:!doctype html|html)/i.test(body.subarray(0, 128).toString()))
          return { error: 'html' }
        return { data: body.toString('base64') }
      }
    } catch {
      if (attempt === 2) return { error: 'network' }
    } finally {
      await response?.dispose()
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)))
  }
}
function status(phase) {
  const text = JSON.stringify({ phase, ...stats })
  writeFileSync(statusPath, text, { mode: 0o600 })
  console.log(text)
}

export function classify(href, base, label = '') {
  let url
  try {
    url = new URL(href, base)
  } catch {
    return null
  }
  if (
    url.hostname !== 'doebrich-stiftung.de' ||
    url.port ||
    url.username ||
    url.password ||
    !['https:', 'http:'].includes(url.protocol)
  )
    return null
  url.protocol = 'https:'
  url.hash = ''
  const q = url.searchParams
  if (
    [...q.keys()].some((k) =>
      /^(delete|del|remove|logout|rename|move|action|edit|upload|mkdir|token|password|username|phpsessid)$/i.test(
        k,
      ),
    )
  )
    return null
  const file = ['file', 'download', 'dl', 'filename', 'getfile'].find((k) => q.has(k))
  if (url.pathname === path && q.has('dir') && !file) {
    const dir = q
      .get('dir')
      .replaceAll('\\', '/')
      .replace(/^\/+|\/+$/g, '')
    if (!dir || dir.split('/').some((s) => s === '.' || s === '..')) return null
    return {
      folder: true,
      name: dir.split('/').at(-1),
      url: origin + path + '?dir=' + encodeURIComponent(q.get('dir')),
      key: dir,
    }
  }
  if (
    !url.pathname.startsWith('/media/') &&
    !file &&
    !url.pathname.startsWith('/files/') &&
    !url.pathname.startsWith('/intern/')
  )
    return null
  if (file && url.pathname !== path && !/download|filemanager/i.test(url.pathname)) return null
  let name
  try {
    name = decodeURIComponent(url.pathname.split('/').at(-1))
  } catch {
    return null
  }
  if (file) name = q.get(file).split('/').at(-1)
  if (!extname(name) && extname(label)) name = label
  if (!name || !extname(name) || /\.php$/i.test(name) || name.includes('/') || name.includes('\\'))
    return null
  return { name, url: url.href, key: url.href, folder: false }
}

async function main() {
  delete process.env.DEBUG
  delete process.env.PWDEBUG
  const { chromium } = await import('@playwright/test')
  const child = spawn(
    'docker',
    ['compose', 'exec', '-T', 'backend', 'flask', '--app', 'wsgi', 'admin', 'import-internal',
      ...process.argv.filter((arg) => ['--review', '--repair'].includes(arg) || /^--shared-revision=[1-9]\d*$/.test(arg))],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    },
  )
  child.on('error', () => child.stdout.destroy())
  child.stdin.on('error', () => {})
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let browser
  try {
    const { limit, extensions } = JSON.parse((await lines.next()).value)
    if (!limit || !extensions.length) throw Error()
    async function inspect(entry) {
      child.stdin.write(JSON.stringify(entry) + '\n')
      const code = (await lines.next()).value
      if (code === 'access_changed') failure(code)
      if (code === 'repaired') stats.files++
      if (code !== 'existing' && !Object.hasOwn(reasons, code)) throw Error()
      return code
    }
    async function send(entry) {
      child.stdin.write(JSON.stringify(entry) + '\n')
      const result = (await lines.next()).value
      if (result === 'access_changed') {
        failure(result)
        throw Error()
      }
      if (!['files', 'folders', 'existing', 'unsupported', 'errors', 'conflicts'].includes(result))
        throw Error()
      if (result === 'errors') failure('storage')
      else stats[result]++
      status('import')
      return result
    }
    browser = await chromium.launch({
      channel: 'msedge',
      headless: false,
      args: ['--disable-sync', '--disable-extensions', '--disable-background-networking'],
    })
    const context = await browser.newContext({ acceptDownloads: false, serviceWorkers: 'block' })
    // A fresh temporary context. No trace, video, storageState, form inspection or request logging.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      return url.origin === origin ? route.continue() : route.abort()
    })
    const page = await context.newPage()
    await page.goto(start, { waitUntil: 'domcontentloaded' })
    status('login')
    await page.waitForURL((u) => u.origin === origin && u.pathname === path, {
      timeout: 1200000,
      waitUntil: 'domcontentloaded',
    })
    const queue = [{ url: start, parts: [] }]
    if (review) {
      writeFileSync(report, '', { mode: 0o600 })
      await page.route('**/*', route => route.request().isNavigationRequest() ? route.fallback() : route.abort())
    }
    const seen = new Set([''])
    const files = new Set()
    status('import')
    while (queue.length) {
      const current = queue.shift()
      const response = await page.goto(current.url, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      })
      const actual = new URL(page.url())
      if (actual.origin !== origin || actual.pathname !== path || !response.ok()) throw Error()
      // Only links in the directory content; never inspect input fields or the login document.
      const links = await page
        .locator('#bigcontent a[href]')
        .evaluateAll((anchors) =>
          anchors.map((a) => [a.getAttribute('href'), a.textContent.trim()]),
        )
      stats.pages++
      if (!links.length) stats.unrecognized++
      for (const [href, label] of links) {
        if (!href || href.startsWith('#') || label === '..') continue
        const item = classify(href, actual.href, label)
        if (!item) {
          if (/\.[a-z0-9]{2,6}$/i.test(label) || /download/i.test(href)) stats.unrecognized++
          continue
        }
        const parts = [...current.parts, item.name]
        if (item.folder) {
          if (seen.has(item.key)) continue
          seen.add(item.key)
          if (seen.size > 5000 || parts.length > 61) throw Error()
          if (review) {
            note(parts, await inspect({ parts, folder: true }))
            queue.push({ url: item.url, parts })
            continue
          }
          const result = await send({ parts })
          if (['existing', 'folders'].includes(result)) queue.push({ url: item.url, parts })
          continue
        }
        const key = JSON.stringify([current.parts, item.key])
        if (files.has(key)) continue
        files.add(key)
        if (review) {
          const check = await inspect({ parts })
          if (check !== 'missing' && !(repair && check === 'case_conflict')) note(parts, check)
          else if (!extensions.includes(extname(item.name).slice(1).toLowerCase())) note(parts, 'unsupported')
          else {
            const result = await fetchFile(context.request, item, limit)
            note(parts, result.error || (result.large ? 'large' : await inspect({ parts, data: result.data })))
          }
          continue
        }
        if (!extensions.includes(extname(item.name).slice(1).toLowerCase())) {
          stats.unsupported++
          const ext = extname(item.name).slice(1).toLowerCase()
          const format = /^(doc|xls|ppt|odt|ods|odp|gif|bmp|tiff?|db|rtf|msg|eml|rar|mp3|mov|avi|wmv|html?)$/.test(ext) ? ext : 'other'
          stats.formats ??= {}
          stats.formats[format] = (stats.formats[format] ?? 0) + 1
          continue
        }
        if (process.argv.includes('--missing-only')) {
          child.stdin.write(JSON.stringify({ parts, check: true }) + '\n')
          const check = (await lines.next()).value
          if (check === 'existing') {
            stats.existing++
            continue
          }
          if (check !== 'missing') throw Error()
        }
        const result = await fetchFile(context.request, item, limit)
        if (result.error) failure(result.error)
        else if (result.large) stats.large++
        else await send({ parts, data: result.data })
      }
      status('import')
    }
    status('done')
  } finally {
    child.stdin.end()
    await browser?.close()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    status('stopped')
    process.exitCode = 1
  })
}
