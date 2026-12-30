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
  await page.goto('/')
})
test('autosave preserves media IDs and next version', async ({ page }) => {
  await page.route('**/api/publications/1/translations/de', (route) =>
    route.request().method() === 'PATCH' ? route.fulfill({ json: { version: 2 } }) : route.fallback(),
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
  await expect(page.getByText('Vorschau', { exact: true })).toHaveCount(0)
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
    await route.fulfill({ json: { ...es, content: { type: 'doc', content: [{ type: 'paragraph' }] } } })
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
  const changes = ['grant:3:news.read', 'revoke:3:news.update'].map((action) => ({ action, created_at }))
  await page.route('**/api/audit-logs**', (route) =>
    route.fulfill({
      json: { total: 1, items: [{ ...changes[0], id: 5, role_name: 'News', actor: 'admin', changes }] },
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
