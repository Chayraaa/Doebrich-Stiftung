import { test, expect } from '@playwright/test'
const types = [
  'news',
  'foundation_news',
  'event',
  'page',
  'travel_report',
  'yearly_report',
  'revista',
  'church_information',
  'scholarship_profile',
]
const data = [
  'Besuch in Guatemala',
  'Jahresbericht 2025',
  'Eine neue Partnerschaft',
  'Reise nach El Salvador',
  'Revista 33',
  'Stipendienvergabe',
].map((title, i) => ({
  id: i + 1,
  type: ['news', 'yearly_report', 'foundation_news', 'travel_report', 'revista', 'event'][i],
  status: i % 3 ? 'published' : 'draft',
  translations: [
    { id: i + 1, title, language_code: 'de', version: 1, published_revision_id: i % 3 ? i : null },
  ],
  updated_at: '2026-12-20T14:00:00Z',
  details: {},
  version: 1,
}))
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  const user = {
    id: 1,
    username: 'test',
    first_name: 'Anna',
    last_name: 'Beispiel',
    roles: ['admin'],
    can_list_users: true,
    permissions: [
      'roles.read',
      'roles.manage_permissions',
      'audit.read',
      'churches.read',
      'churches.create',
      'churches.update',
      'churches.delete',
      'scholarship_recipients.read',
      'scholarship_recipients.create',
      'scholarship_recipients.update',
      'scholarship_recipients.delete',
      'countries.read',
      'countries.create',
      'countries.update',
      'countries.delete',
      'languages.read',
      'languages.update',
      ...types.flatMap((k) => ['read', 'update', 'create', 'publish'].map((a) => k + '.' + a)),
    ],
  }
  const routes = {
    'auth/me': user,
    'auth/csrf': { csrf_token: 'test' },
    publications: { items: data, total: data.length },
    languages: {
      items: [
        { code: 'de', native_name: 'Deutsch', is_default: true },
        { code: 'es', native_name: 'Español' },
      ],
    },
    'editor-options': { countries: [] },
    'publications/1': data[0],
    'publications/1/translations/de': {
      ...data[0].translations[0],
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
    roles: { roles: [{ id: 2, name: 'Redaktion', permissions: [] }] },
    permissions: {
      permissions: ['news.read', 'news.update', 'media.read', 'media.create'],
      dependencies: { 'news.update': ['news.read', 'media.read', 'media.create'] },
    },
    'roles/2/permissions': {},
  }
  routes.media = {
    items: [
      {
        id: 13,
        original_filename: 'Photo.png',
        mime_type: 'image/png',
        urls: { preview: '/preview.png' },
      },
    ],
  }
  user.permissions.push(
    'media.create',
    'media.read',
    'roles.create',
    'users.assign_role',
    'users.read',
    'users.update',
    'users.delete',
    'users.reset_password',
  )
  routes['role-assignments'] = {
    users: [
      {
        id: 2,
        first_name: 'Karl',
        last_name: 'Beispiel',
        username: 'karl',
        email: 'k@example.org',
        role_ids: [],
      },
    ],
    roles: [{ id: 2, name: 'Redaktion', editable: true, missing_permissions: ['media.read'] }],
  }
  routes['audit-logs'] = {
    items: [
      {
        id: 1,
        actor: 'admin',
        target: 'editor',
        action: 'grant:3:news.read',
        created_at: data[0].updated_at,
      },
    ],
    total: 1,
  }
  await page.route('**/api/**', (route) => {
    const key = new URL(route.request().url()).pathname.slice(5)
    return route.fulfill({ json: routes[key] || {}, status: key in routes ? 200 : 404 })
  })
  await page.goto('/content')
})
test('expand and collapse editorial subpages', async ({ page }) => {
  const child = {
    ...data[0],
    id: 99,
    type: 'page',
    details: { identifier: 'child' },
    translations: [{ ...data[0].translations[0], title: 'Weitere Dokumentation' }],
  }
  await page.route('**/api/publications?**', (r) =>
    r.fulfill({ json: { items: [{ ...data[0], children: [child] }], total: 1 } }),
  )
  await page.reload()
  const toggle = page.locator('.tree-toggle')
  await toggle.click()
  await expect(page.getByText('Weitere Dokumentation')).toBeVisible()
  await toggle.click()
  await expect(page.getByText('Weitere Dokumentation')).toHaveCount(0)
  for (const kind of ['news', 'page', 'travel_report']) {
    const request = page.waitForRequest(
      (req) =>
        req.url().includes('/api/publications?') &&
        new URL(req.url()).searchParams.get('type') === kind,
    )
    await page.goto('/content/' + kind)
    expect(new URL((await request).url()).searchParams.get('hierarchy')).toBe('tree')
    await page.locator('.tree-actions button').click()
    await expect(page.getByText('Weitere Dokumentation')).toBeVisible()
    await page.locator('.tree-actions button').click()
    await expect(page.getByText('Weitere Dokumentation')).toHaveCount(0)
  }
})
test('attach a standalone page to a news item from the editor', async ({ page }) => {
  const child = {
    id: 99,
    type: 'page',
    identifier: 'bilder',
    version: 3,
    titles: { de: 'Reisebilder' },
    parent_id: null,
  }
  await page.route('**/api/editor-options?scope=hierarchy', (route) =>
    route.fulfill({ json: { items: [child] } }),
  )
  await page.route('**/api/publications/99', (route) => {
    const body = route.request().postDataJSON()
    expect(body.version).toBe(3)
    expect(body.parent_id).toBe(1)
    child.parent_id = body.parent_id
    return route.fulfill({ json: child })
  })
  await page.goto('/editor/1/de')
  await page.getByRole('button', { name: 'Bestehende Seite zuordnen' }).click()
  await page.getByRole('option', { name: /Reisebilder/ }).click()
  await expect(page.locator('.page-children .tree-parent')).toHaveText('Reisebilder')
  await page.getByRole('button', { name: 'Neue Unterseite' }).click()
  await expect(page).toHaveURL(/new\/page\/de/)
})
test('create a news draft and start a linked child in one step', async ({ page }) => {
  let items = []
  await page.route('**/api/editor-options?scope=hierarchy', (r) => r.fulfill({ json: { items } }))
  await page.route('**/api/publications', (r) => {
    const body = r.request().postDataJSON()
    items = [{ id: 76, type: 'news', titles: { de: body.translation.title } }]
    return r.fulfill({ status: 201, json: { id: 76 } })
  })
  await page.goto('/new/news/de')
  const button = page.getByRole('button', { name: 'Entwurf speichern und Unterseite anlegen' })
  await expect(button).toBeDisabled()
  await page.getByPlaceholder('Titel eingeben').fill('Schulfest')
  await button.click()
  await expect(page).toHaveURL(/new\/page\/de/)
  await expect(page.getByRole('button', { name: 'Übergeordneter Inhalt' })).toContainText(
    'Schulfest',
  )
})
test('news-only editor can start a subpage but cannot detach it', async ({ page }) => {
  const permissions = ['news.read', 'news.create', 'news.update']
  await page.route('**/api/auth/me', (r) =>
    r.fulfill({
      json: {
        id: 1,
        username: 'test',
        first_name: 'Anna',
        last_name: 'Test',
        roles: [],
        permissions,
      },
    }),
  )
  const items = [{ id: 1, type: 'news', permission_type: 'news', titles: { de: 'Schulfest' } }]
  await page.route('**/api/editor-options?scope=hierarchy', (r) => r.fulfill({ json: { items } }))
  await page.goto('/editor/1/de')
  await expect(page.getByRole('button', { name: 'Bestehende Seite zuordnen' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Neue Unterseite' }).click()
  await expect(page.getByText('Berechtigungen von Neuigkeiten')).toBeVisible()
  await page.getByRole('button', { name: 'Übergeordneter Inhalt' }).click()
  await expect(page.getByRole('option', { name: 'Eigenständige Seite' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /Schulfest/ })).toBeVisible()
})
test('sidebar logo has a visible size in both themes', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => localStorage.setItem('theme', value), theme)
    await page.reload()
    const logo = page.locator('aside .brand-link')
    await expect(logo).toHaveAttribute('href', '/')
    const image = logo.locator('.' + theme + '-brand')
    await expect(image).toBeVisible()
    await image.evaluate((img) => img.decode())
    expect((await image.boundingBox()).width).toBeGreaterThan(150)
  }
})

test('edit an account and confirm removal', async ({ page }) => {
  let account = {
    id: 2,
    first_name: 'Karl',
    last_name: 'Beispiel',
    username: 'karl',
    email: 'k@example.org',
    role_ids: [],
  }
  await page.route('**/api/role-assignments', (route) =>
    route.fulfill({ json: { users: account ? [account] : [], roles: [] } }),
  )
  await page.route('**/api/users/2', (route) => {
    const request = route.request()
    if (request.method() === 'DELETE') {
      account = null
      return route.fulfill({ status: 204 })
    }
    if (request.method() === 'PATCH') {
      expect(request.postDataJSON()).toEqual({ first_name: 'Karla', email: 'neu@example.org' })
      account = { ...account, ...request.postDataJSON() }
    }
    return route.fulfill({ json: account })
  })
  await page.goto('/users')
  await page.getByTitle('Benutzer bearbeiten').click()
  await page.getByLabel('Vorname').fill('Karla')
  await page.getByLabel('E-Mail').fill('neu@example.org')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByText('Karla Beispiel', { exact: true })).toBeVisible()
  await page.getByTitle('Benutzer löschen').click()
  await page.getByRole('button', { name: 'Abbrechen' }).click()
  await page.getByTitle('Benutzer löschen').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Benutzer löschen' }).click()
  await expect(page.getByText('Karla Beispiel', { exact: true })).toHaveCount(0)
})

test('autosave preserves media IDs and next version', async ({ page }) => {
  await page.route('**/api/publications/1/translations/de', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ json: { version: 2 } })
      : route.fallback(),
  )
  await page.getByText('Besuch in Guatemala').click()
  await page.getByTitle('Medien einfügen').click()

  const save = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByText('Photo.png').click()
  await page.getByLabel('Alternativtext', { exact: true }).fill('Foto')
  await page.getByRole('button', { name: 'Bestätigen' }).click()
  const body = (await save).postDataJSON()
  expect(body.autosave).toBe(true)
  await expect(page.getByText('Automatisch gesichert · keine neue Version')).toBeVisible()
  const image = body.content.content.find((n) => n.type === 'image')
  expect(image.attrs.mediaId).toBe(13)
  expect(image.attrs.src).toBeUndefined()
  await expect(page.getByText('Nicht gespeichert')).toHaveCount(0)
  const manual = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByRole('button', { name: 'Version speichern' }).click()
  expect((await manual).postDataJSON().version).toBe(2)
})
test.describe('English', () => {
  test.use({ locale: 'en-GB' })
  test('audit log', async ({ page }) => {
    await page.getByRole('button', { name: 'Audit log' }).click()
    await expect(page.getByText('Permission granted')).toBeVisible()
    await expect(page.getByText('admin → editor')).toBeVisible()
  })
})
test('content and editor', async ({ page }) => {
  await expect(page.getByText('Besuch in Guatemala')).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: 'dist/list.png' })
  await page.getByText('Besuch in Guatemala').click()
  await page.locator('.tiptap').click()
  const original = await page.locator('.tiptap').elementHandle()
  await page.getByTitle('Fett', { exact: true }).click()
  await page.keyboard.type('Hallo')
  const request = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByRole('button', { name: 'Version speichern' }).click()
  expect((await request).postDataJSON().content.content[0].content[0].marks[0].type).toBe('bold')
  await expect(page.getByText('Version gespeichert', { exact: true })).toBeVisible()
  expect(await original.evaluate((el) => el.isConnected)).toBe(true)
  await expect(page.locator('.tiptap')).toHaveText('Hallo')
  await page.getByText('Español').click()
  await expect(page.locator('.title')).toHaveValue('')
})
test('role group selection', async ({ page }) => {
  let release
  const ready = new Promise((resolve) => {
    release = resolve
  })
  let requests = 0
  await page.route('**/api/roles', async (route) => {
    requests++
    await ready
    await route.fallback()
  })
  await expect(page.getByText('Besuch in Guatemala')).toBeVisible()
  const pending = page.waitForRequest('**/api/roles')
  await page.getByRole('button', { name: 'Rollen' }).click()
  await pending
  await expect(page.getByText('Besuch in Guatemala')).toBeVisible()
  release()
  await page.locator('.entry').click()
  await page.locator('dialog summary').first().click()
  expect(requests).toBe(1)
  await page.getByRole('button', { name: 'Alle auswählen' }).click()
  await page.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Alle auswählen' }).click()
  await page.getByRole('button', { name: 'Rechte ergänzen' }).click()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2)
  await expect(page.locator('dialog summary').last()).toContainText('2 / 2')
  await page.getByRole('button', { name: 'Alle abwählen' }).click()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
})
test('mobile theme and editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.mobile').first().getByTitle('Dunkles Design').click()
  await page.getByText('Neuer Inhalt').click()
  await page.locator('dialog').getByText('Neuigkeiten', { exact: true }).click()
  await expect(page.locator('.tiptap')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  if (process.env.SHOTS) await page.screenshot({ path: 'dist/mobile.png' })
})

test('interface locale persists without losing the open translation', async ({ page }) => {
  await page.getByText('Besuch in Guatemala').click()
  await page.locator('.title').fill('Neuer Titel')
  await page.locator('aside').getByTitle('English').click()
  await expect(page.getByRole('button', { name: 'Save version', exact: true })).toBeVisible()
  await expect(page.locator('.title')).toHaveValue('Neuer Titel')
  await expect(page.getByText('News', { exact: true }).first()).toBeVisible()
  await page.locator('aside').getByTitle('Deutsch').click()
  await expect(page.getByRole('button', { name: 'Version speichern', exact: true })).toBeVisible()
  await page.locator('aside').getByTitle('English').click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Save version', exact: true })).toBeVisible()
})

test('user role shortcuts and reset confirmation', async ({ page }) => {
  await page.goto('/users')
  await page.getByTitle('Passwort zurücksetzen').click()
  await expect(page.getByRole('dialog')).toContainText('Karl Beispiel')
  const popup = page.getByRole('dialog')
  await popup.evaluate((el) => {
    window.closedSmoothly = false
    new MutationObserver(() => {
      if (el.dataset.closing === 'true') window.closedSmoothly = true
    }).observe(el, { attributes: true })
  })
  await page.getByText('Abbrechen').click()
  await expect(popup).toHaveCount(0)
  expect(await page.evaluate(() => window.closedSmoothly)).toBe(true)
  await page.locator('main').getByRole('button', { name: 'Rollen' }).click()
  await page.getByText('Berechtigungen', { exact: true }).click()
  await expect(page).toHaveURL(/roles\/2$/)
  await expect(page.getByRole('dialog', { name: 'Redaktion' })).toBeVisible()
  await page.goBack()
  await page.locator('main').getByRole('button', { name: 'Rollen' }).click()
  await page.getByText('Neue Rolle').click()
  await expect(page).toHaveURL(/roles\/new$/)
})
test('dirty navigation and inline details', async ({ page }) => {
  await page.getByText('Besuch in Guatemala').click()
  await expect(page).toHaveURL(/editor\/1\/de$/)
  await expect(page.locator('.editor-details')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Vorschau', exact: true })).toBeVisible()
  await page.locator('.tiptap').click()
  await expect(page.locator('.tiptap')).toHaveCSS('outline-style', 'none')
  if (process.env.SHOTS) await page.screenshot({ path: 'dist/editor.png' })
  await expect(page.getByText('Nicht öffentlich', { exact: true })).toBeVisible()
  await page.locator('.title').fill('Neuer Entwurf')
  await expect(page.locator('.dirty-dot')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toContainText('Änderungen verwerfen')
  await page.getByText('Weiter bearbeiten').click()
  await expect(page.locator('.title')).toHaveValue('Neuer Entwurf')
  await page.getByText('Español').click()
  await page.getByRole('button', { name: 'Verwerfen', exact: true }).click()
  await expect(page).toHaveURL(/editor\/1\/es$/)
  await expect(page.locator('.title')).toHaveValue('')
})

test('keep the old translation visible until the next document arrives', async ({ page }) => {
  const es = { id: 2, language_code: 'es', title: 'Visita a Guatemala', version: 1 }
  await page.route('**/api/publications/1', (route) =>
    route.fulfill({ json: { ...data[0], translations: [...data[0].translations, es] } }),
  )
  let release
  const ready = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/publications/1/translations/es', async (route) => {
    await ready
    await route.fulfill({
      json: { ...es, content: { type: 'doc', content: [{ type: 'paragraph' }] } },
    })
  })
  await page.getByText('Besuch in Guatemala').click()
  const pending = page.waitForRequest('**/api/publications/1/translations/es')
  await page.getByText('Español').click()
  await pending
  await expect(page.locator('.title')).toHaveValue('Besuch in Guatemala')
  await expect(page.locator('.tiptap')).toBeVisible()
  release()
  await expect(page.locator('.title')).toHaveValue(es.title)
})

test('type menu supports keyboard selection', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Typ' }).click()
  await expect(page.getByRole('option', { name: 'Typ' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { name: 'Neuigkeiten', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Typ' })).toContainText('Neuigkeiten')
})

test('assigning an incomplete role requires consent', async ({ page }) => {
  const sent = []
  await page.route('**/api/users/2/roles/2', (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ status: 204 })
  })
  await page.goto('/users')
  await page.locator('main').getByRole('button', { name: 'Rollen' }).click()
  const role = page.getByRole('checkbox', { name: 'Redaktion' })
  await role.click()
  await page.getByRole('button', { name: 'Abbrechen' }).click()
  await expect(role).not.toBeChecked()
  expect(sent).toHaveLength(0)
  await role.click()
  await page.getByRole('button', { name: 'Ergänzen und zuweisen' }).click()
  await expect.poll(() => sent).toEqual([{ grant: ['media.read'] }])
})

test('audit groups animate both ways and respect reduced motion', async ({ page }) => {
  const created_at = data[0].updated_at
  const changes = ['grant:3:news.read', 'revoke:3:news.update'].map((action) => ({
    action,
    created_at,
  }))
  await page.route('**/api/audit-logs**', (route) =>
    route.fulfill({
      json: {
        total: 1,
        items: [{ ...changes[0], id: 5, role_name: 'News', actor: 'admin', changes }],
      },
    }),
  )
  await page.goto('/audit')
  const group = page.locator('.audit-group')
  const trigger = group.locator('summary')
  await expect(trigger).toHaveCSS('border-bottom-width', '0px')
  for (const state of [true, false]) {
    const heights = await group.evaluate(async (el) => {
      const samples = [el.offsetHeight]
      el.querySelector('summary').click()
      const start = performance.now()
      do {
        await new Promise(requestAnimationFrame)
        samples.push(el.offsetHeight)
      } while (performance.now() - start < 320)
      return samples
    })

    expect(new Set(heights).size).toBeGreaterThan(2)
    await expect(group.locator('.audit-changes')).toBeVisible({ visible: state })
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await trigger.click()
  await expect(group.locator('.audit-changes')).toBeVisible()
  expect(await group.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0)
})

test('country management creates, edits and deletes', async ({ page }) => {
  let items = []
  await page.route('**/api/countries**', (route) => {
    const req = route.request()
    if (req.method() === 'GET') return route.fulfill({ json: { items } })
    if (req.method() === 'DELETE') {
      items = []
      return route.fulfill({ status: 204 })
    }
    items = [{ id: 1, ...req.postDataJSON() }]
    return route.fulfill({ json: items[0] })
  })
  await page.getByRole('button', { name: 'Länder', exact: true }).click()
  await page.getByText('Land hinzufügen').click()
  await page.getByRole('combobox', { name: 'Name' }).fill('Guat')
  await page.getByRole('option', { name: /Guatemala/ }).click()
  await expect(page.getByLabel(/ISO-Code/)).toHaveValue('GT')
  await page.getByText('Speichern', { exact: true }).click()
  await page.getByRole('button', { name: /Guatemala/ }).click()
  await page.getByRole('combobox', { name: 'Name' }).fill('Chile')
  await page.getByText('Speichern', { exact: true }).click()
  await page.getByRole('button', { name: /Chile/ }).click()
  await page.getByText('Löschen', { exact: true }).click()
  await page.getByText('Bestätigen', { exact: true }).click()
  await expect(page.getByText('Noch keine Einträge')).toBeVisible()
})
test('language management protects default and updates by stable code', async ({ page }) => {
  const items = [
    {
      name: 'Deutsch',
      native_name: 'Deutsch',
      code: 'de',
      sort_order: 1,
      active: true,
      is_default: true,
    },
    {
      name: 'Spanisch',
      native_name: 'Español',
      code: 'es',
      sort_order: 2,
      active: true,
      is_default: false,
    },
  ]
  await page.route('**/api/languages?include_inactive=true', (route) =>
    route.fulfill({ json: { items } }),
  )
  await page.route('**/api/languages/es', (route) => route.fulfill({ json: items[1] }))
  await page.getByRole('button', { name: 'Sprachen', exact: true }).click()
  await expect(page.getByText('Sprache hinzufügen')).toHaveCount(0)
  const grip = page.getByRole('button', { name: 'Verschieben · Deutsch' })
  await page.route('**/api/languages/order', (route) => route.fulfill({ status: 204 }))
  const order = page.waitForRequest((r) => r.method() === 'PUT')
  await expect(grip).toBeVisible()
  await grip.focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('status')).toContainText('area de')
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})))
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('status')).toContainText('es')
  await page.keyboard.press('Space')
  expect((await order).postDataJSON()).toEqual({ codes: ['es', 'de'] })
  await expect(grip).toBeEnabled()
  await page.locator('main .entry').first().click()
  await expect(page.getByRole('checkbox', { name: 'Aktiv' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.locator('main .entry').last().click()
  await expect(page.getByLabel('Sprachcode')).toBeDisabled()
  await page.getByRole('checkbox', { name: 'Standardsprache' }).click()
  const result = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByText('Speichern', { exact: true }).click()
  expect((await result).postDataJSON()).toEqual({
    name: 'Spanisch',
    native_name: 'Español',
    active: true,
    is_default: true,
  })
})

test('suggest language by native name', async ({ page }) => {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: {
        id: 1,
        username: 'test',
        first_name: 'Anna',
        last_name: 'Beispiel',
        roles: [],
        permissions: ['languages.read', 'languages.create'],
      },
    }),
  )
  await page.goto('/languages')
  await page.getByText('Sprache hinzufügen').click()
  const name = page.getByRole('combobox', { name: 'Name' })
  await name.fill('franc')
  await page.getByRole('option', { name: /Französisch/ }).click()
  await expect(page.getByLabel('Sprachcode')).toHaveValue('fr')
  await expect(page.getByLabel('Eigenbezeichnung')).toHaveValue('Français')
  const result = page.waitForRequest((r) => r.method() === 'POST')
  await page.getByText('Speichern', { exact: true }).click()
  expect((await result).postDataJSON()).toEqual({
    name: 'Französisch',
    native_name: 'Français',
    code: 'fr',
    active: true,
  })
})

test('drag language with a pointer and reload', async ({ page }) => {
  const rows = ['de', 'es', 'fr'].map((code, index) => ({
    code,
    name: code,
    native_name: code,
    active: true,
    sort_order: index + 1,
  }))
  let ordered = rows
  await page.route('**/api/languages?include_inactive=true', (route) =>
    route.fulfill({ json: { items: ordered } }),
  )
  await page.route('**/api/languages/order', (route) => {
    ordered = route
      .request()
      .postDataJSON()
      .codes.map((code) => rows.find((r) => r.code === code))
    return route.fulfill({ status: 204 })
  })
  await page.goto('/languages')
  const grips = page.locator('.grip')
  await grips.first().hover()
  const end = await grips.last().boundingBox()
  await page.mouse.down()
  await page.mouse.move(end.x + 10, end.y + end.height / 2, { steps: 14 })
  await page.mouse.up()
  await expect.poll(() => ordered.map((r) => r.code)).toEqual(['es', 'fr', 'de'])
  await page.reload()
  await expect(grips.last()).toHaveAccessibleName('Verschieben · de')
})

function testPdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 2 /Kids [3 0 R 4 0 R] >>',
    ...Array(2).fill('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> >>'),
  ]
  let pdf = '%PDF-1.4\n',
    table = 'xref\n0 5\n0000000000 65535 f \n'
  objects.forEach((obj, i) => {
    table += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  return pdf + table + 'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF'
}

test('PDF drop, preview, resize and save without downloading', async ({ page }) => {
  const downloads = []
  page.on('download', (d) => downloads.push(d))
  page.on('request', (req) => {
    if (req.url().endsWith('/download')) downloads.push(req.url())
  })
  await page.route('**/api/media', (route) =>
    route.fulfill({
      json: { id: 42, mime_type: 'application/pdf', original_filename: 'Test.pdf' },
    }),
  )
  await page.route('**/api/media/42/preview', (route) =>
    route.fulfill({ contentType: 'application/pdf', body: testPdf() }),
  )
  const saved = []
  await page.route('**/api/publications/1/translations/de', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback()
    saved.push(route.request().postDataJSON())
    return route.fulfill({ json: { version: saved.length + 1 } })
  })
  await page.getByText('Besuch in Guatemala').click()
  const editor = page.locator('.tiptap')
  await editor.evaluate((el, pdf) => {
    const dt = new DataTransfer()
    dt.items.add(new File([pdf], 'Test.pdf', { type: 'application/pdf' }))
    const rect = el.getBoundingClientRect()
    el.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: rect.left + 50,
        clientY: rect.top + 50,
      }),
    )
  }, testPdf())
  await page.getByText('Test.pdf', { exact: true }).click()
  await expect(page.locator('dialog canvas')).toBeVisible()
  await page.getByTitle('Nächste Seite').click()
  await expect(page.locator('dialog canvas')).toHaveAttribute('aria-label', 'PDF-Seite 2')
  await page.keyboard.press('Escape')
  await page.getByTitle('Zum Download', { exact: true }).click()
  await page.locator('aside').getByTitle('English').click()
  await expect(editor.locator('.media-mode')).toHaveText('Download')
  await expect(editor.getByTitle('Open preview')).toBeVisible()
  await editor.getByTitle('Embedded', { exact: true }).click()
  await expect(editor.getByTitle('Next page')).toBeVisible()
  await page.locator('aside').getByTitle('Deutsch').click()
  await expect(editor.locator('.media-mode')).toHaveText('Eingebettet')
  await expect(editor.getByTitle('Nächste Seite')).toBeVisible()
  await expect(editor.locator('canvas')).toBeVisible()
  const handle = page.getByTitle('Größe ändern', { exact: true })
  await handle.hover()
  await page.mouse.down()
  await page.mouse.move(0, 0, { steps: 5 })
  await page.mouse.up()
  await expect
    .poll(() => saved.at(-1)?.content.content.find((n) => n.type === 'file')?.attrs)
    .toMatchObject({ mediaId: 42, display: 'embed', widthPercent: 20, readerHeight: 200 })
  expect(downloads).toEqual([])
})

test('cover and media dialog accept dropped files', async ({ page }) => {
  let count = 0
  await page.route('**/api/media', (route) =>
    route.fulfill({ json: { id: ++count, mime_type: 'image/png', original_filename: 'Foto.png' } }),
  )
  await page.route('**/api/media/*/preview', (route) => route.fulfill({ status: 200, body: '' }))
  await page.getByText('Besuch in Guatemala').click()
  const drop = (el) =>
    el.evaluate((node) => {
      const dt = new DataTransfer()
      dt.items.add(new File(['png'], 'Foto.png', { type: 'image/png' }))
      for (const type of ['dragover', 'drop'])
        node.dispatchEvent(
          new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }),
        )
    })
  await drop(page.locator('.cover-drop'))
  await expect(page.locator('.thumb')).toHaveAttribute('src', '/api/media/1/preview')
  await page.getByTitle('Medien einfügen').click()
  await drop(page.locator('.media-drop'))
  await page.getByRole('button', { name: 'Bestätigen' }).click()
  await expect(page.locator('.tiptap img')).toHaveAttribute('src', '/api/media/2/preview')
  expect(count).toBe(2)
})

for (const recipient of [true, false]) {
  test(recipient ? 'manage scholarship recipient' : 'manage church', async ({ page }) => {
    const endpoint = recipient ? 'scholarship-recipients' : 'churches'
    const title = recipient ? 'Stipendiaten' : 'Kirchen'
    let items = []
    await page.route('**/api/countries', (route) =>
      route.fulfill({ json: { items: [{ id: 7, name: 'Guatemala', iso_code: 'GT' }] } }),
    )
    await page.route('**/api/' + endpoint + '**', (route) => {
      const req = route.request()
      if (req.method() === 'GET') return route.fulfill({ json: { items } })
      if (req.method() === 'DELETE') {
        items = []
        return route.fulfill({ status: 204 })
      }
      items = [{ id: 2, country_name: 'Guatemala', ...items[0], ...req.postDataJSON() }]
      return route.fulfill({ json: items[0] })
    })
    await page.getByRole('button', { name: title, exact: true }).click()
    await expect(page).toHaveURL(new RegExp('/' + endpoint + '$'))
    await page.getByText(recipient ? 'Stipendiat hinzufügen' : 'Kirche hinzufügen').click()
    const save = page.getByRole('button', { name: 'Speichern', exact: true })
    if (recipient) {
      await page.getByLabel('Vorname').fill('Ana')
      await page.getByLabel('Nachname').fill('Luna')
      await page.getByLabel('Förderbeginn').fill('2026-03-01')
    } else {
      await page.getByLabel('Name', { exact: true }).fill('Iglesia')
      await page.getByLabel('Kürzel').fill('ILAG')
    }
    await expect(save).toBeDisabled()
    await page.getByRole('combobox', { name: 'Land' }).click()
    await page.getByRole('option', { name: 'Guatemala' }).click()
    await page.getByRole('button', { name: 'Bild auswählen' }).click()
    await page.getByText('Photo.png').click()
    await save.click()
    const row = page.locator('main .entry')
    await expect(row).toContainText(recipient ? 'Ana Luna' : 'ILAG')
    expect(items[0].country_id).toBe(7)
    expect(items[0][recipient ? 'profile_picture_id' : 'logo_id']).toBe(13)
    await row.click()
    await page.getByText('Entfernen', { exact: true }).click()
    await save.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(items[0][recipient ? 'profile_picture_id' : 'logo_id']).toBe(null)
    await row.click()
    await page.getByRole('button', { name: 'Löschen' }).click()
    await page.getByRole('button', { name: 'Bestätigen' }).click()
    await expect(row).toHaveCount(0)
  })
}

test('former recipient without surname keeps year precision', async ({ page }) => {
  const row = {
    id: 1,
    first_name: 'Ana Rosa',
    last_name: null,
    country_id: 7,
    country_name: 'Guatemala',
    is_former: true,
    scholarship_start_year: 2017,
    scholarship_end_year: null,
    scholarship_start: null,
    scholarship_end: null,
  }
  await page.route('**/api/countries', (route) =>
    route.fulfill({ json: { items: [{ id: 7, name: 'Guatemala' }] } }),
  )
  await page.route('**/api/scholarship-recipients', (route) =>
    route.fulfill({ json: { items: [row] } }),
  )
  await page.route('**/api/scholarship-recipients/1', (route) => route.fulfill({ json: row }))
  await page.goto('/scholarship-recipients')
  await page.getByRole('button', { name: 'Aktuell', exact: true }).click()
  await expect(page.locator('main .entry')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ehemalige', exact: true }).click()
  await page.getByText('Ana Rosa', { exact: true }).click()
  await expect(page.getByLabel('Förderbeginn')).toHaveValue('2017')
  const save = page.waitForRequest((r) => r.method() === 'PATCH')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  expect((await save).postDataJSON()).toMatchObject({
    last_name: null,
    scholarship_start_year: 2017,
    scholarship_start: null,
    scholarship_end: null,
    is_former: true,
  })
})

test('search recipients by partial names without accents', async ({ page }) => {
  await page.route('**/api/editor-options', (route) =>
    route.fulfill({
      json: {
        recipients: [
          { id: 1, name: 'Ana María' },
          { id: 2, name: 'José Luis' },
          { id: 3, name: 'José Manuel' },
        ],
      },
    }),
  )
  await page.goto('/new/scholarship_profile/de')
  const trigger = page.getByRole('button', { name: 'Geförderte Person' })
  await trigger.click()
  const search = page.getByRole('combobox', { name: 'Person suchen' })
  await expect(search).toBeFocused()
  await search.fill('josE')
  await expect(page.getByRole('option')).toHaveCount(2)
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(trigger).toHaveText('José Manuel')
  await trigger.click()
  await search.fill('nobody')
  await expect(page.getByText('Keine Person gefunden')).toBeVisible()
  await search.press('Escape')
  await expect(trigger).toHaveText('José Manuel')
  await trigger.click()
  await search.fill('mari an')
  await page.getByRole('option', { name: 'Ana María' }).click()
  await expect(trigger).toHaveText('Ana María')
})

test('preview renders the unsaved article with the public layout', async ({ page }) => {
  await page.getByText('Besuch in Guatemala').click()
  await page.locator('.title').fill('Neuer Titel')
  await page.locator('.tiptap').fill('Frischer Text')
  await page.getByRole('button', { name: 'Vorschau', exact: true }).click()
  const preview = page.frameLocator('iframe[title="Beitragsvorschau"]')
  await expect(preview.locator('.web-article h1')).toHaveText('Neuer Titel')
  await expect(preview.locator('.web-prose')).toContainText('Frischer Text')
  await page.getByRole('button', { name: 'Schließen' }).click()
  await expect(page.locator('.tiptap')).toHaveText('Frischer Text')
})

test('Revista details allow a PDF or a searchable internal page', async ({ page }) => {
  const issue = {
    ...data[0],
    type: 'revista',
    details: { issue_number: 32, release_year: 2026, supplement_page: '/de/download' },
  }
  await page.route('**/api/publications/1', (r) => r.fulfill({ json: issue }))
  await page.route('**/api/public/publications?**', (r) => r.fulfill({ json: { items: [] } }))
  await page.route('**/api/media?**', (r) =>
    r.fulfill({
      json: { items: [{ id: 7, original_filename: 'Test.pdf', mime_type: 'application/pdf' }] },
    }),
  )
  await page.goto('/editor/1/de')
  await expect(page.locator('.editor-details a[href="/de/download"]')).toBeVisible()
  await page.getByText('PDF auswählen').click()
  await page.getByText('Test.pdf').click()
  await expect(page.locator('a[href="/media/7"]')).toBeVisible()
  await page.getByRole('button', { name: 'Zusatzmaterial' }).click()
  await page.getByLabel('Seiten durchsuchen').fill('transparenz')
  await page
    .getByRole('option', { name: /^Transparenz/ })
    .first()
    .click()
  await expect(page.locator('.editor-details a[href="/de/transparenz"]')).toBeVisible()
  const request = page.waitForRequest(
    (r) => r.method() === 'PATCH' && r.url().endsWith('/publications/1'),
  )
  await page.getByText('Version speichern', { exact: true }).click()
  expect((await request).postDataJSON().details).toEqual({
    ...issue.details,
    supplement_page: '/de/transparenz',
    supplement_pdf_id: null,
  })
})

test('insert, edit and remove an internal editor link', async ({ page }) => {
  await page.route('**/api/public/publications?**', (r) => r.fulfill({ json: { items: [] } }))
  await page.getByText('Besuch in Guatemala').click()
  await page.locator('.tiptap').click()
  await page.getByTitle('Link', { exact: true }).click()
  await page.getByRole('button', { name: 'Zielseite' }).click()
  await page.getByLabel('Seiten durchsuchen').fill('Geförderte Personen')
  await page
    .getByRole('option', { name: /Geförderte Personen/ })
    .first()
    .click()
  await page.getByText('Link übernehmen').click()
  const link = page.locator('.tiptap a')
  await expect(link).toHaveAttribute('href', '/de/profile')
  await expect(link).toHaveText('Geförderte Personen')
  await link.click()
  await page.getByTitle('Link', { exact: true }).click()
  await page.getByText('Externer Link').click()
  await page.getByLabel('Adresse', { exact: true }).fill('https://example.org')
  await page.getByText('Link übernehmen').click()
  await expect(link).toHaveAttribute('href', 'https://example.org')
  await link.click()
  await page.getByTitle('Link', { exact: true }).click()
  await page.getByText('Link entfernen').click()
  await expect(link).toHaveCount(0)
})

test('gallery preserves image order and splits into individual blocks', async ({ page }) => {
  await page.route('**/api/media?*', (route) =>
    route.fulfill({
      json: {
        items: [13, 14].map((id) => ({
          id,
          original_filename: id + '.png',
          mime_type: 'image/png',
          urls: { preview: '/preview.png' },
        })),
      },
    }),
  )
  await page.getByText('Besuch in Guatemala').click()
  await page.getByTitle('Bildergalerie').click()
  const modal = page.getByRole('dialog')
  await modal.getByText('13.png').click()
  await expect(modal.getByText('Übernehmen')).toBeDisabled()
  await modal.getByText('14.png').click()
  await modal.getByTitle('Nach vorne').last().click()
  const save = page.waitForRequest((r) => r.method() === 'PATCH')
  await modal.getByText('Übernehmen').click()
  const gallery = (await save).postDataJSON().content.content.find((n) => n.type === 'gallery')
  expect(gallery.content.map((n) => n.attrs.mediaId)).toEqual([14, 13])
  await page.getByText('Galerie bearbeiten').click()
  await expect(modal.locator('.album-selection img').first()).toHaveAttribute(
    'src',
    '/api/media/14/preview',
  )
  await page.keyboard.press('Escape')
  await page.getByText('In Einzelbilder umwandeln').click()
  await expect(page.locator('.album-block')).toHaveCount(0)
  await expect(page.locator('.tiptap img')).toHaveCount(2)
})

test('catalog keeps fast typing and restores the list scroll position on back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 620 })
  const search = page.getByRole('searchbox')
  await search.pressSequentially('Guatemala', { delay: 10 })
  await expect(search).toHaveValue('Guatemala')
  await expect(page).toHaveURL(/search=Guatemala/)
  await page.evaluate(() => window.scrollTo(0, 220))
  await page.getByText('Besuch in Guatemala').click()
  await expect(page).toHaveURL(/editor/)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(search).toHaveValue('Guatemala')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(220)
})

test('catalog filters, sorting, page size and column preferences survive navigation', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Titel', exact: true }).click()
  await expect(page).toHaveURL(/sort=title/)
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Filter' })
  await panel.getByText('Español').click()
  await panel.getByRole('combobox', { name: 'Sprachversion' }).click()
  await page.getByRole('option', { name: 'Fehlt' }).click()
  await panel.getByText('Anwenden').click()
  await expect(page).toHaveURL(/translation=missing/)
  await page.getByRole('combobox', { name: 'Einträge pro Seite' }).click()
  await page.getByRole('option', { name: '25 pro Seite' }).click()
  await expect(page).toHaveURL(/size=25/)
  await page.getByRole('button', { name: 'Ansicht' }).click()
  await page.getByRole('dialog').getByText('Erstellt', { exact: true }).click()
  await page.keyboard.press('Escape')
  const url = page.url()
  await page.getByText('Besuch in Guatemala').click()
  await expect(page).toHaveURL(/editor/)
  await page.goBack()
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('columnheader', { name: 'Erstellt', exact: true })).toBeVisible()
  await page.getByText('Filter zurücksetzen').click()
  await expect(page).not.toHaveURL(/translation=/)
})
