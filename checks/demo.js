/* global maps */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { launchBrowser } from './browser.js'

const home = 'https://map-track-pos.utilmind.com/'
const base = 'http://map.test/demo/'
const pos = 'map-track-pos.demo.pos'

// Exercise the generated page with local libraries, without a CDN or tile server.
async function serve(route) {
    const { origin, pathname } = new URL(route.request().url())
    if (origin === 'http://map.test' && /^\/(demo\/(demo\.js|demo\.css|favicon\.svg)?|dist\/(map-track-pos|leaflet-rotate)\.js)$/.test(pathname)) {
        return route.fulfill({ path: pathname === '/demo/' ? 'demo/index.html' : pathname.slice(1) })
    }
    const file = pathname.split('/').pop()
    if (file === 'form-saver.min.js') {
        return route.fulfill({ path: 'node_modules/form-saver-vanilla/dist/form-saver.min.js' })
    }
    if (file === 'leaflet-rotate.js') {
        return route.fulfill({ path: 'node_modules/leaflet-rotate/dist/leaflet-rotate.js' })
    }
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

test('published demo advertises only the canonical map URL in its sitemap', async () => {
    const robots = await readFile('dist/demo/robots.txt', 'utf8')
    const sitemap = await readFile('dist/demo/sitemap.xml', 'utf8')
    assert.ok(robots.includes('Sitemap: ' + home + 'sitemap.xml'))
    assert.deepEqual(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), match => match[1]), [home])
})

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

    await t.test('shared map links keep the canonical demo URL and link back to FormSaver', async t => {
        const page = await open(t)
        await page.goto(base + '#50.4501,30.5234,12z&engine=leaflet2&rotate=0&show-hash=1&format=center')
        await ready(page, 'leaflet2')
        assert.ok(await page.isChecked('#include-filters'))

        assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), home)
        assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), home)
        assert.equal(await page.locator('meta[property="og:site_name"]').getAttribute('content'), 'map-track-pos')
        const data = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())
        assert.equal(data.url, home)
        assert.equal(data.image, await page.locator('meta[property="og:image"]').getAttribute('content'))
        const link = page.getByRole('link', { name: 'Try FormSaver' })
        assert.equal(await link.getAttribute('href'), 'https://form-saver.utilmind.com/')
    })

    await t.test('FormSaver restores the toolbar without overwriting the map URL or saving on pans', async t => {
        const page = await open(t)
        const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('map-track-pos.demo.settings')))
        await page.goto(base + '?engine=leaflet&rotate=1#50,30,9z&filter=1')
        await ready(page, 'leaflet')
        await page.check('[value=bounds]')
        assert.match(page.url(), /&filter=1$/)
        await page.uncheck('#show-hash')
        const saved = await settings()
        assert.equal(saved.values.engine, 'leaflet')
        assert.equal(saved.values.format, 'bounds')
        assert.equal(saved.values.rotate, true)
        assert.equal(saved.values['show-hash'], false)
        assert.ok(saved.meta.savedAt)
        await page.evaluate(() => maps.get('leaflet').panBy([40, 20], { animate: false }))
        assert.deepEqual(await settings(), saved)

        // No URL or stored coordinates to infer any toolbar state from.
        await page.evaluate(key => localStorage.removeItem(key), pos)
        await page.goto(base)
        await ready(page, 'leaflet')
        assert.ok(await page.isChecked('#rotate'))
        assert.ok(await page.isChecked('[value=bounds]'))
        assert.equal(await page.isChecked('#show-hash'), false)
        await page.goto(base + '?engine=leaflet2&rotate=0#44,22,9z&filter=1')
        await ready(page, 'leaflet2')
        assert.equal(await page.isChecked('#rotate'), false)
        assert.ok(await page.isChecked('#show-hash'))
        assert.ok(await page.isChecked('[value=center]'))
        assert.equal(new URL(page.url()).hash, '#44,22,9z&filter=1')
        await page.getByRole('link', { name: 'Kyiv' }).click()
        assert.equal((await settings()).values.format, 'bounds')
    })

    await t.test('filter sharing is opt-in and preserves the view and unrelated parameters', async t => {
        const page = await open(t)
        const suffix = '&filter=a%2Cb&tag=1&tag=2'
        await page.goto(base + '?engine=leaflet&rotate=1#50,30,9z' + suffix)
        await ready(page, 'leaflet')
        const toggle = page.getByRole('checkbox', { name: 'Include filters to #hash' })
        assert.ok(await toggle.evaluate(input => input.closest('article') && input.form?.matches('.modes')))
        assert.equal(await toggle.isChecked(), false)
        await toggle.check()
        const shared = () => new URL(page.url()).hash
        const center = '#50,30,9z&engine=leaflet&rotate=1&show-hash=1&format=center' + suffix
        assert.equal(shared(), center)
        assert.equal(new URL(page.url()).search, '')
        assert.equal(await page.locator('#hash').textContent(), center)
        await page.check('[value=bounds]')
        assert.equal(shared(), '#' + await stored(page) + '&engine=leaflet&rotate=1&show-hash=1&format=bounds' + suffix)
        await page.evaluate(() => maps.get('leaflet').panBy([40, 20], { animate: false }))
        const link = page.url()
        const other = await open(t)
        await other.goto(link)
        await ready(other, 'leaflet')
        assert.ok(await other.isChecked('#include-filters'))
        assert.ok(await other.isChecked('#rotate'))
        assert.ok(await other.isChecked('[value=bounds]'))
        assert.equal(other.url(), link)
        await other.uncheck('#rotate')
        await ready(other, 'leaflet')
        assert.ok(new URL(other.url()).hash.includes('&rotate=0&'))
        await other.click('#leaflet2')
        await ready(other, 'leaflet2')
        assert.ok(new URL(other.url()).hash.includes('&engine=leaflet2&rotate=0&'))
        assert.ok(other.url().endsWith(suffix))

        await page.uncheck('#show-hash')
        assert.equal(shared(), '')
        assert.ok(await toggle.isDisabled())
        await page.check('#show-hash')
        assert.equal(page.url(), link)
        await toggle.uncheck()
        assert.equal(shared(), '#' + await stored(page) + suffix)
        assert.equal(new URL(page.url()).search, '?engine=leaflet&rotate=1')
        await page.reload()
        await ready(page, 'leaflet')
        assert.equal(await toggle.isChecked(), false)
    })

    await t.test('the map still opens when FormSaver is unavailable', async t => {
        const page = await open(t)
        await page.route('**/form-saver.min.js*', route => route.abort())
        await page.goto(base + '#44,22,9z&filter=1')
        await ready(page, 'leaflet2')
        assert.equal(await stored(page), '44,22,9z')
        assert.equal(new URL(page.url()).hash, '#44,22,9z&filter=1')
        await page.uncheck('#show-hash')
        assert.equal(new URL(page.url()).hash, '')
        await page.check('#show-hash')
        assert.equal(new URL(page.url()).hash, '#44,22,9z&filter=1')
    })

    await t.test('a rotation link carries both angles across Leaflet versions, MapLibre and reloads', async t => {
        const page = await open(t)
        await page.goto(base + '?engine=leaflet2&rotate=1#50,30,9z,45b,25p&filter=1')
        await ready(page, 'leaflet2')
        for (const engine of ['leaflet2', 'leaflet', 'maplibre', 'leaflet2']) {
            await page.click('#' + engine)
            await ready(page, engine)
            assert.equal(await page.isVisible('#rotate'), engine !== 'maplibre')
            assert.equal(await page.isChecked('#rotate'), true)
            assert.match(new URL(page.url()).hash, /,45b,25p&filter=1$/)
        }
        await page.uncheck('#show-hash')
        await page.reload()
        await ready(page, 'leaflet2')
        assert.equal(new URL(page.url()).hash, '')
        assert.match(await stored(page), /,45b,25p$/)
        await page.click('#reset')
        assert.doesNotMatch(await stored(page), /[bp]$/)
    })

    await t.test('flat Leaflet tabs preserve GL orientation while moving the shared view', async t => {
        const page = await open(t)
        await page.goto(base + '?engine=maplibre#50,30,9z,-37b,25p&filter=1')
        await ready(page, 'maplibre')
        for (const engine of ['leaflet', 'leaflet2']) {
            await page.click('#' + engine)
            await ready(page, engine)
            assert.equal(await page.isChecked('#rotate'), false)
            assert.doesNotMatch(await stored(page), /[bp]$/)
        }
        await page.evaluate(() => {
            maps.get('leaflet2').setView([48, 12], 8, { animate: false })
        })
        await page.click('#maplibre')
        await ready(page, 'maplibre')
        assert.match(new URL(page.url()).hash, /,7z,-37b,25p&filter=1$/)
        const [lat, lng] = (await stored(page)).split(',').map(Number)
        assert.ok(Math.abs(lat - 48) < 1e-8 && Math.abs(lng - 12) < 1e-8)
        await page.click('#leaflet')
        await ready(page, 'leaflet')
        await page.click('#reset')
        await page.click('#maplibre')
        await ready(page, 'maplibre')
        assert.doesNotMatch(await stored(page), /[bp]$/)
    })

    await t.test('flat Leaflet hides angles without losing the original GL bounds link', async t => {
        const page = await open(t)
        const hash = '#51,29x49,31,45b,25p&filter=1'
        await page.goto(base + '?engine=maplibre' + hash)
        await ready(page, 'maplibre')
        await page.click('#leaflet')
        await ready(page, 'leaflet')
        assert.equal(new URL(page.url()).hash, '#51,29x49,31&filter=1')
        await page.uncheck('#show-hash')
        await page.click('#maplibre')
        await ready(page, 'maplibre')
        assert.equal(await stored(page), '51,29x49,31,45b,25p')
        await page.check('#show-hash')
        assert.equal(new URL(page.url()).hash, hash)
    })

    await t.test('tilted Prague landmarks stay in place across Leaflet and GL tabs', async t => {
        const page = await open(t)
        const bounds = '50.243670905204425,14.119071664815216x49.961335384813694,14.809078859273049'
        await page.goto(base + '?engine=leaflet2&rotate=1#' + bounds + ',64.15923864511979b,44.5p')
        await ready(page, 'leaflet2')
        let reference
        for (const engine of ['leaflet2', 'maplibre', 'leaflet', 'leaflet2']) {
            await page.click('#' + engine)
            await ready(page, engine)
            const points = await page.evaluate(id => {
                const map = maps.get(id)
                return [[50.2, 14.46], [50.1, 14.66], [50, 14.26]].map(([lat, lng]) => {
                    const point = id === 'maplibre' ? map.project([lng, lat]) : map.latLngToContainerPoint([lat, lng])
                    return [point.x, point.y]
                })
            }, engine)
            reference ??= points
            points.forEach(([x, y], i) => {
                const [left, top] = reference[i]
                assert.ok(Math.hypot(x - left, y - top) < 1, engine + ' displaced point ' + i)
            })
        }
    })

    await t.test('toggling rotation loads the adapter on demand and preserves the map', async t => {
        const page = await open(t)
        const requests = []
        page.on('request', request => {
            if (request.url().includes('leaflet-rotate')) {
                requests.push(request.url())
            }
        })
        await page.goto(base + '?engine=leaflet#48,12,8z')
        await ready(page, 'leaflet')
        assert.equal(requests.length, 0)
        for (const enabled of [true, false, true]) {
            await page.setChecked('#rotate', enabled)
            await ready(page, 'leaflet')
            assert.equal(await page.isVisible('.leaflet-control-rotate'), enabled)
            assert.equal(new URL(page.url()).searchParams.has('rotate'), enabled)
            const [lat, lng, zoom] = (await stored(page)).split(',')
            assert.ok(Math.abs(Number(lat) - 48) < 1e-8)
            assert.ok(Math.abs(Number(lng) - 12) < 1e-8)
            assert.equal(zoom, '8z')
        }
        assert.equal(requests.length, 2)
        await page.click('[value=bounds]')
        await page.click('.cities a')
        assert.equal(new URL(page.url()).hash, await page.locator('.cities a').first().getAttribute('href'))
    })

    for (const engine of ['leaflet2', 'leaflet']) {
        await t.test(engine + ' accepts right-button drags after re-enabling rotation', async t => {
            const page = await open(t)
            await page.goto(base + '?engine=' + engine + '#48,12,8z')
            await ready(page, engine)
            for (const enabled of [true, false, true]) {
                await page.setChecked('#rotate', enabled)
                await ready(page, engine)
                if (!enabled) {
                    assert.doesNotMatch(await stored(page), /[bp]$/)
                    continue
                }
                const box = await page.locator('.stage').boundingBox()
                const x = box.x + box.width / 2
                const y = box.y + box.height / 2 - 20
                await page.mouse.move(x, y)
                await page.mouse.down({ button: 'right' })
                await page.mouse.move(x + 60, y - 20, { steps: 4 })
                await page.mouse.up({ button: 'right' })
                await page.waitForFunction(() => /,-[\d.]+b,10p$/.test(globalThis.location.hash))
                assert.equal(await stored(page), new URL(page.url()).hash.slice(1))
            }
        })
    }

    await t.test('dragging the compass updates bounds, and disabling rotation drops both angles', async t => {
        const page = await open(t)
        await page.setViewportSize({ width: 375, height: 780 })
        await page.goto(base + '?engine=leaflet2&rotate=1#51,29x49,31&filter=1')
        await ready(page, 'leaflet2')
        const help = page.getByRole('button', { name: 'About map rotation' })
        await help.focus()
        assert.ok(await page.isVisible('#rotate-tip'))
        assert.match(await page.innerText('#rotate-tip'), /leaflet-rotate/)
        await page.keyboard.press('Escape')
        assert.equal(await page.isVisible('#rotate-tip'), false)
        assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth))

        const compass = await page.locator('.leaflet-control-rotate-toggle').boundingBox()
        await page.mouse.move(compass.x + 10, compass.y + 10)
        await page.mouse.down()
        await page.mouse.move(compass.x + 60, compass.y - 50, { steps: 4 })
        await page.mouse.up()
        await page.waitForFunction(() => /b,[\d.]+p&filter=1$/.test(globalThis.location.hash))
        const tilted = new URL(page.url()).hash
        assert.match(tilted, /x.*b,.*p&filter=1$/)
        await page.reload()
        await ready(page, 'leaflet2')
        assert.equal(new URL(page.url()).hash, tilted)
        await page.uncheck('#rotate')
        await ready(page, 'leaflet2')
        assert.equal(new URL(page.url()).hash, tilted.replace(/,-[\d.]+b,[\d.]+p/, ''))
    })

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
