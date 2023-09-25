// Renders scripts/thumb.html to public/thumb.png (2400×1260: 1200×630 at a
// device scale of 2) with headless Chrome. playwright-core is not a
// dependency: point PLAYWRIGHT_CORE at an installed copy, or run it where
// `playwright-core` resolves.
import { fileURLToPath } from 'node:url'

const core = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const { chromium } = core.default ?? core
// PLAYWRIGHT_CHANNEL=chrome uses the installed Google Chrome instead
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, colorScheme: 'light' })
await page.goto(new URL('thumb.html', import.meta.url).href)
await page.waitForLoadState('networkidle')
await page.screenshot({ path: fileURLToPath(new URL('../public/thumb.png', import.meta.url)) })
await browser.close()
