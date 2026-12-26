import assert from 'node:assert/strict'
import test from 'node:test'
import { launchBrowser } from './browser.js'

const base = 'http://map.test/demo/'
const pos = 'map-track-pos.demo.pos'

// Exercise the generated page with local libraries, without a CDN or tile server.
async function serve(route) {
    const { origin, pathname } = new URL(route.request().url())
    if (origin === 'http://map.test' && /^\/(demo\/(demo\.js|demo\.css|favicon\.svg)?|dist\/map-track-pos\.js)$/.test(pathname)) {
        return route.fulfill({ path: pathname === '/demo/' ? 'demo/index.html' : pathname.slice(1) })
    }
    const file = pathname.split('/').pop()
    if (/^leaflet\.(css|js)$/.test(file)) {
        const library = pathname.includes('leaflet@1.') ? 'leaflet-v1' : 'leaflet'
        return route.fulfill({ path: 'node_modules/' + library + '/dist/' + file })
    }
    if (/^maplibre-gl(-shared|-worker)?\.(mjs|css)$/.test(file)) {
        return route.fulfill({
            path: 'node_modules/maplibre-gl/dist/' + file,
            contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript',
            headers: { 'Access-Control-Allow-Origin': '*' }
        })
    }
    return route.abort()
}

async function ready(page, engine) {
    await page.locator('.stage[data-engine="' + engine + '"][aria-busy=false]').waitFor()
    assert.equal(await page.locator('#error').isVisible(), false)
}

function stored(page) {
    return page.evaluate(key => localStorage.getItem(key)?.split('|')[0], pos)
}

test('demo viewport tracking', { timeout: 60000 }, async t => {
    const browser = await launchBrowser(t)
    if (!browser) {
        return
    }

    async function open(t) {
        const page = await browser.newPage()
        page.setDefaultTimeout(8000)
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        t.after(async () => {
            await page.close()
            assert.deepEqual(errors, [])
        })
        await page.route('**/*', serve)
        return page
    }

    await t.test('switching before the first engine loads preserves the link and its scale', async t => {
        const page = await open(t)
        const pending = Promise.withResolvers()
        await page.route('**/mapbox-gl.css', route => route.fulfill({ contentType: 'text/css', body: '' }))
        await page.route('**/mapbox-gl.js', route => pending.resolve(route))
        await page.goto(base + '?engine=mapbox#40,-74,9z&category=cafes', { waitUntil: 'domcontentloaded' })
        const request = await pending.promise
        await page.click('#leaflet')
        await ready(page, 'leaflet')
        await request.fulfill({ body: '', contentType: 'text/javascript' })
        assert.equal(page.url(), base + '?engine=leaflet#40,-74,10z&category=cafes')
        assert.equal(await stored(page), '40,-74,10z')
    })

    await t.test('toggling the hash preserves exact bounds until the map moves', async t => {
        const page = await open(t)
        const bounds = '50.5,30.4x50.4,30.65'
        const url = base + '?engine=leaflet2#' + bounds + '&filter=1'
        await page.goto(url)
        await ready(page, 'leaflet2')
        await page.uncheck('#show-hash')
        assert.equal(new URL(page.url()).hash, '')
        assert.equal(await stored(page), bounds)
        await page.check('#show-hash')
        assert.equal(page.url(), url)
        await page.click('#reset')
        assert.notEqual(await stored(page), bounds)
        assert.equal(new URL(page.url()).hash, '#' + await stored(page) + '&filter=1')
    })

    await t.test('MapLibre keeps city bounds across reloads, checkbox changes and tab switches', async t => {
        const page = await open(t)
        await page.goto(base + '?engine=maplibre')
        await ready(page, 'maplibre')
        const city = page.getByRole('link', { name: 'Kyiv' })
        const hash = await city.getAttribute('href')
        await city.click()
        await page.uncheck('#show-hash')
        assert.equal(await stored(page), hash.slice(1))
        await page.reload()
        await ready(page, 'maplibre')
        await page.check('#show-hash')
        assert.equal(new URL(page.url()).hash, hash)
        await page.click('#leaflet2')
        await ready(page, 'leaflet2')
        assert.equal(new URL(page.url()).hash, hash)
    })

    await t.test('GL and Leaflet share storage, load once and prefer a fresh link over storage', async t => {
        const page = await open(t)
        const requests = []
        page.on('request', request => {
            if (/\/(leaflet|maplibre-gl)\.(m?js|css)$/.test(request.url())) {
                requests.push(request.url())
            }
        })
        await page.goto(base + '?engine=leaflet#44,22,10z')
        await ready(page, 'leaflet')
        assert.equal(requests.length, 2)
        await page.uncheck('#show-hash')
        await page.goto(base + '?engine=maplibre')
        await ready(page, 'maplibre')
        assert.equal(await stored(page), '44,22,9z')
        assert.equal(new URL(page.url()).hash, '')
        for (const engine of ['leaflet', 'maplibre', 'leaflet']) {
            await page.click('#' + engine)
            await ready(page, engine)
        }
        assert.equal(requests.length, 6)
        assert.equal(await stored(page), '44,22,10z')
        await page.goto(base + '?engine=leaflet2#51,12,11z')
        await ready(page, 'leaflet2')
        assert.equal(await stored(page), '51,12,11z')
    })
})
