import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// The public snapshot contains no CMS markup or scripts. Serve each article separately.
export function foundationArchive() {
  const pages = JSON.parse(readFileSync(new URL('./website.json', import.meta.url), 'utf8'))
  const files = new Map()
  const index = {}
  const search = {}
  function text(nodes) {
    return nodes
      .map((n) =>
        typeof n === 'string'
          ? n
          : ['img', 'file', 'br', 'hr'].includes(n[0])
            ? ''
            : text(n.at(-1)),
      )
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  }
  for (const [path, { body, ...meta }] of Object.entries(pages)) {
    const content = JSON.stringify(body)
    const file =
      'stiftungsarchiv/' + createHash('sha256').update(content).digest('hex').slice(0, 20) + '.json'
    files.set(file, content)
    index[path] = { ...meta, file: '/' + file }
    search[path] = text(body)
  }
  files.set('stiftungsarchiv/index.json', JSON.stringify(index))
  files.set('stiftungsarchiv/suche.json', JSON.stringify(search))
  return {
    name: 'foundation-archive',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const data = files.get(request.url.slice(1))
        if (!data) return next()
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.end(data)
      })
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
