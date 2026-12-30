import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/public/foundation', (route) =>
    route.fulfill({
      json: {
        foundation: null,
        mandates: [],
        reports: [2026, 2025].map((year) => ({
          year,
          donations: 10000,
          returns: 0,
          endowments: 0,
          funds: 10000,
          scholarships: 9000,
          operations: 800,
          bank_fees: 300,
          balance: -100,
          recipients: 2,
          notes: 'Hinweis ' + year,
        })),
      },
    }),
  )
  await page.route('**/api/public/publications**', (route) =>
    route.fulfill({
      json: {
        items: [
          ...Array.from({ length: 3 }, (_, idx) => ({
            id: idx + 1,
            type: 'news',
            title: 'Meldung ' + idx,
          })),
          { id: 5, type: 'yearly_report', details: { year: 2025 }, title: 'Jahresbericht 2025' },
          {
            id: 6,
            type: 'revista',
            details: { issue_number: 33, release_year: 2026 },
            title: 'Revista Dezember 2026',
            pdf_id: 15,
            content: {
              type: 'doc',
              content: [{ type: 'file', attrs: { display: 'preview', mediaId: 15, name: 'Heft' } }],
            },
          },
          { id: 8, type: 'scholarship_profile', title: 'Ana (El Salvador)', former: false },
        ]
          .map((item) => ({ ...item, published_at: '2026-01-10', slug: 'beitrag' }))
          .filter(
            (item) => !new URL(route.request().url()).pathname.endsWith('/6') || item.id === 6,
          ),
      },
    }),
  )
})
test('German light homepage, navigation and archive search', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('.web-story')).toHaveCount(3)
  await page.getByLabel('Nächstes Bild').click()
  await expect(page.locator('.web-hero img')).toHaveAttribute('src', '/stiftung/slide41.jpg')
  await page.getByRole('button', { name: 'Veröffentlichungen' }).click()
  await page.getByRole('navigation').getByText('Jahresberichte').click()
  await expect(page.locator('main').getByText('Jahresbericht 2025')).toBeVisible()
  await page.getByRole('link', { name: 'Suche', exact: true }).click()
  await page.getByRole('searchbox').fill('Revista Dezember 2026')
  await page.locator('main').getByText('Revista Dezember 2026', { exact: true }).first().click()
  await expect(page.locator('.web-prose a').first()).toHaveAttribute('href', '/media/15')
})
test('profile images, funding years and PDF covers use released media', async ({ page }) => {
  await page.route('**/media/*/thumbnail', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>',
    }),
  )
  await page.goto('/de/revista')
  await expect(page.locator('.issue-page img')).toHaveAttribute('src', '/media/15/thumbnail')
  await expect(page.locator('.issue .pdf-action')).toHaveAttribute('href', '/media/15/download')
  await page.route('**/api/public/publications**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 7,
            title: 'Ana Pérez (Guatemala)',
            type: 'scholarship_profile',
            slug: 'ana',
            countries: ['Guatemala'],
            cover_id: 42,
            start_year: 2022,
            former: false,
          },
        ],
      },
    }),
  )
  await page.goto('/de/profile?art=current')
  const profile = page.locator('.person-tile')
  await expect(profile.locator('img')).toHaveAttribute('src', '/media/42/thumbnail')
  await expect(profile).toContainText('Seit 2022')
  await expect(profile).not.toContainText('Aktuell')
  await page.getByRole('combobox', { name: 'Land' }).click()
  await page.getByRole('option', { name: 'Guatemala' }).click()
  await expect(page).toHaveURL(/land=Guatemala/)
})

test('public navigation on phones and former CMS URLs', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 820 })
  await page.goto('/pages/de/partnerkirchen.php')
  await expect(page).toHaveURL(/\/de\/partnerkirchen$/)
  await page.getByLabel('Menü').click()
  await page.getByRole('button', { name: 'Stipendien', exact: true }).click()
  await page.getByRole('navigation').getByText('Geförderte Personen').click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Geförderte Personen')
  const card = page.locator('.person-tile').first()
  await expect(card.getByRole('heading')).toHaveText('Ana')
  await expect(card.locator('.person-place')).toHaveText('El Salvador')
  await expect(card.locator('.person-photo')).toHaveText('A')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
test('published German content and media use public URLs only', async ({ page }) => {
  const requests = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname.startsWith('/api/')) requests.push(url)
  })
  await page.route('**/api/public/publications**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 7,
            type: 'news',
            slug: 'bericht',
            title: 'Bericht aus Guatemala',
            published_at: '2026-10-11',
            content: {
              type: 'doc',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Beispieltext' }] },
                {
                  type: 'file',
                  attrs: {
                    mediaId: 9,
                    mimeType: 'application/pdf',
                    name: 'Anhang',
                    display: 'preview',
                  },
                },
              ],
            },
          },
        ],
      },
    }),
  )
  await page.goto('/')
  await page.getByText('Bericht aus Guatemala').click()
  await expect(page.getByText('Beispieltext')).toBeVisible()
  await expect(page.getByText('Anhang')).toHaveAttribute('href', '/media/9')
  expect(
    requests.every(
      (url) =>
        url.pathname === '/api/public/foundation' ||
        (url.pathname.startsWith('/api/public/') && url.searchParams.get('language') === 'de'),
    ),
  ).toBeTruthy()
})

test('transparency defaults to the latest report and supports older years', async ({ page }) => {
  await page.goto('/de/transparenz')
  await expect(page.getByText('Hinweis 2026')).toBeVisible()
  const total = page.locator('.ledger .subtotal').filter({ hasText: 'Summe Mittelverwendung' })
  await expect(total.locator('dd')).toHaveText(/100\s*€/)
  await page.getByRole('navigation', { name: 'Geschäftsjahr' }).getByText('2025').click()
  await expect(page.getByText('Hinweis 2025')).toBeVisible()
  await expect(page.getByText('Hinweis 2026')).toHaveCount(0)
})

test('donation settings hide inactive portals and use the configured references', async ({
  page,
}) => {
  await page.route('**/api/public/foundation', (route) =>
    route.fulfill({
      json: {
        reports: [],
        mandates: [],
        donations: {
          recipient: 'Teststiftung',
          purpose: 'Förderung 2027',
          capital_purpose: 'Kapital',
          portal_url: 'https://www.spendenportal.de/main/',
          gooding_url: '',
          wecanhelp_url: '',
          pdf_path: '',
        },
      },
    }),
  )
  await page.goto('/de/spenden')
  const main = page.locator('main')
  await expect(main.getByText('Teststiftung')).toBeVisible()
  await expect(main.getByText('„Förderung 2027“')).toBeVisible()
  await expect(main.getByRole('link', { name: 'Spendenportal' })).toHaveAttribute(
    'href',
    'https://www.spendenportal.de/main/',
  )
  await expect(main.getByRole('link', { name: /WeCanHelp|Gooding|Infoblatt/ })).toHaveCount(0)
})

test('managed URLs show released page edits and never restore archived text after withdrawal', async ({
  page,
}) => {
  const item = {
    id: 99,
    type: 'page',
    slug: 'neue-downloads',
    title: 'Aktuelle Downloads',
    details: { identifier: 'download' },
    content: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Neues Infoblatt' }] }],
    },
  }
  let published = true
  await page.route('**/api/public/publications**', (route) =>
    route.fulfill({ json: { items: published ? [item] : [] } }),
  )
  await page.goto('/de/download')
  await expect(page.locator('main h1')).toHaveText(item.title)
  await expect(page.locator('main')).toContainText('Neues Infoblatt')
  published = false
  await page.reload()
  await expect(page.locator('main')).toContainText('nicht veröffentlicht')
  await expect(page.locator('main a[href^="/archiv/"]')).toHaveCount(0)
})

test('events show generated previews and legacy reports open the full event', async ({ page }) => {
  const item = {
    id: 123,
    type: 'event',
    title: 'Stiftungstreffen',
    slug: 'stiftungstreffen',
    details: { start_date: '2026-07-11T22:00:00Z' },
    excerpt: 'Vorschau aus dem Bericht',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Vollständiger Bericht zum Treffen' }],
        },
      ],
    },
  }
  await page.route('**/api/public/publications**', (route) =>
    route.fulfill({ json: { items: [item] } }),
  )
  await page.goto('/de/veranstaltungen')
  await expect(page.locator('main')).toContainText('Vorschau aus dem Bericht')
  await expect(page.locator('main')).toContainText('12.07.2026')
  await page.goto(
    '/de/die-stiftung/stiftungsleben/stiftungsleben-2026/stiftungstreffen-12.-juli-2026',
  )
  await expect(page).toHaveURL(/beitrag\/123\/stiftungstreffen$/)
  await expect(page.locator('.web-prose')).toContainText('Vollständiger Bericht zum Treffen')
  await expect(page.locator('main')).not.toContainText('Weiterlesen')
})

test('browser locale, language override and responsive embeds', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'languages', { get: () => ['es-MX'] }),
  )
  await page.route('**/api/public/foundation', (route) =>
    route.fulfill({
      json: {
        reports: [],
        mandates: [],
        languages: [
          { code: 'de', native_name: 'Deutsch' },
          { code: 'es', native_name: 'Español' },
        ],
      },
    }),
  )
  await page.route('**/api/public/publications**', (route) => {
    const params = new URL(route.request().url()).searchParams
    const es = params.get('language') === 'es' && params.get('fallback') === 'de'
    return route.fulfill({
      json: {
        items: [
          {
            id: 15,
            type: 'revista',
            slug: 'heft',
            title: es ? 'Edición' : 'Ausgabe',
            language_code: es ? 'es' : 'de',
            details: { issue_number: 1 },
            content: {
              type: 'doc',
              content: [
                {
                  type: 'file',
                  attrs: { display: 'embed', mediaId: 18, mimeType: 'application/pdf' },
                },
              ],
            },
          },
        ],
      },
    })
  })
  await page.goto('/de/beitrag/15/heft')
  await expect(page.locator('h1')).toHaveText('Edición')
  const picker = page.getByRole('button', { name: 'Sprache der Beiträge' })
  await picker.click()
  await page.getByRole('button', { name: 'Deutsch', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('Ausgabe')
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Ausgabe')
  await page.setViewportSize({ width: 375, height: 720 })
  await picker.click()
  await page.getByRole('button', { name: 'Browsersprache' }).click()
  await expect(page.locator('h1')).toHaveText('Edición')
  const frame = page.locator('.web-file iframe')
  await expect(frame).toHaveAttribute('src', '/media/18#zoom=page-fit&view=Fit')
  expect((await frame.boundingBox()).height).toBeLessThan(720)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
