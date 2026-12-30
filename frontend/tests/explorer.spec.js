import { test, expect } from '@playwright/test'

test('browser back restores the file list and folder tree after loading', async ({ page }) => {
  const root = {
    id: 'root',
    name: '/',
    parent_id: null,
    folder: true,
    permissions: ['read'],
    updated_at: '2026-01-01T10:00:00Z',
  }
  const items = [
    root,
    ...Array.from({ length: 80 }, (_, i) => ({
      ...root,
      id: String(i),
      name: 'Folder ' + i,
      parent_id: 'root',
    })),
  ]
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/me')
      return route.fulfill({
        json: {
          id: 1,
          username: 'test',
          first_name: 'Test',
          last_name: 'User',
          roles: [],
          permissions: ['explorer.read'],
        },
      })
    return route.fulfill({ json: path === '/api/explorer' ? { items, extensions: [] } : {} })
  })
  await page.goto('/explorer')
  const folder = page.locator('.drive-item[title="Folder 60"]')
  await folder.scrollIntoViewIfNeeded()
  const tree = page.locator('.drive-tree')
  await tree.evaluate((el) => {
    el.scrollTop = 320
  })
  const y = await page.evaluate(() => window.scrollY)
  expect(y).toBeGreaterThan(500)
  await folder.click()
  await expect(page.getByText('Dieser Ordner ist leer')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.goBack()
  await expect(folder).toBeInViewport()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y)
  await expect.poll(() => tree.evaluate((el) => el.scrollTop)).toBe(320)
})

test('private explorer navigation, file actions and sharing', async ({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  const permissions = [
    'read',
    'manage_permissions',
    'download',
    'upload',
    'delete',
    'restore',
    'rename',
    'create_folder',
    'move',
    'copy',
    'purge',
  ]
  const root = {
    name: '/',
    folder: true,
    id: 'root',
    parent_id: null,
    permissions,
    updated_at: '2026-01-01T10:00:00Z',
  }
  const items = [
    root,
    { ...root, id: 'folder', parent_id: 'root', name: 'Vorstand' },
    {
      ...root,
      id: 'file',
      name: 'Notiz.txt',
      folder: false,
      parent_id: 'folder',
      mime_type: 'text/plain',
      size: 5,
    },
  ]
  let saved
  await page.route('**/api/**', (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(5)
    const json = {
      'auth/me': {
        id: 1,
        username: 'test',
        first_name: 'Test',
        last_name: 'User',
        roles: ['Admin'],
        permissions: ['users.read', 'roles.read', ...permissions.map((p) => 'explorer.' + p)],
      },
      'auth/csrf': { csrf_token: 'test' },
      users: { users: [] },
      roles: { roles: [{ id: 3, name: 'Team' }] },
      explorer: { items, extensions: ['txt'], max_mb: 20 },
      'explorer/folder/access': {
        inherit: true,
        revision: 1,
        grantable: permissions,
        rules: [],
        full: true,
      },
    }[path]
    if (req.method() === 'PUT') {
      saved = req.postDataJSON()
      return route.fulfill({ status: 204 })
    }
    if (path === 'explorer/root/upload') {
      expect(req.headers()['x-csrf-token']).toBe('test')
      expect(req.postDataBuffer().toString()).toContain('filename="Upload.txt"')
      items.push({ ...items[2], id: 'uploaded', name: 'Upload.txt', parent_id: 'root' })
      return route.fulfill({ status: 201, json: { id: 'uploaded' } })
    }
    if (path === 'explorer/actions') {
      const body = req.postDataJSON()
      if (body.action === 'rename') items[2].name = body.name
      if (body.action === 'delete') items[2].deleted = true
      if (body.action === 'restore') items[2].deleted = false
      return route.fulfill({ status: 204 })
    }
    return route.fulfill({ json: json || {}, status: json ? 200 : 404 })
  })
  await page.goto('/explorer')
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['hello'], 'Upload.txt', { type: 'text/plain' }))
    return data
  })
  await page.locator('.drive-content').dispatchEvent('drop', { dataTransfer })
  await expect(page.getByText('Upload.txt', { exact: true })).toBeVisible()
  await page.getByRole('treeitem', { name: 'Vorstand' }).click()
  await expect(page.getByText('Notiz.txt', { exact: true })).toBeVisible()
  await page.getByTitle('Rechte verwalten').click()
  const dialog = page.getByRole('dialog').first()
  await dialog.getByRole('button', { name: 'Rolle oder Person hinzufügen' }).click()
  await page.getByText('Rolle · Team').click()
  await dialog.getByLabel('Hochladen').check()
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect.poll(() => saved?.rules[0]).toEqual({ role_id: 3, permissions: ['read', 'upload'] })
  await page.getByTitle('Aktionen · Notiz.txt').click()
  await dialog.getByText('Umbenennen').click()
  await dialog.getByLabel('Name', { exact: true }).fill('Neu.txt')
  await dialog.getByText('Umbenennen', { exact: true }).last().click()
  await expect(page.getByText('Neu.txt', { exact: true })).toBeVisible()
  await page.getByTitle('Kacheln').click()
  await page.getByText('Neu.txt', { exact: true }).click({ button: 'right' })
  await dialog.getByRole('button', { name: 'Löschen', exact: true }).click()
  await dialog.getByRole('button', { name: 'Löschen', exact: true }).click()
  await expect(page.getByText('Dieser Ordner ist leer')).toBeVisible()
  await page.getByRole('button', { name: 'Papierkorb' }).click()
  await page.getByTitle('Aktionen · Neu.txt').click()
  await dialog.getByRole('button', { name: 'Wiederherstellen' }).click()
  await dialog.getByRole('button', { name: 'Wiederherstellen' }).click()
  await expect(page.getByText('Der Papierkorb ist leer')).toBeVisible()
})
