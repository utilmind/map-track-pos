import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import * as gl from 'maplibre-gl'
import { createGLHelpers } from 'map-track-pos'
import { chromium } from 'playwright-core'

test('MapLibre parses shared links into native bounds without modifying the ES module', () => {
    const helpers = createGLHelpers(gl)
    const hash = '50.5,30.65x50.4,30.4,22b,35p'
    const view = helpers.getViewportInfo('#' + hash + '&category=cafes')
    assert.ok(view.bounds instanceof gl.LngLatBounds)
    assert.deepEqual(view.bounds.toArray(), [[30.4, 50.4], [30.65, 50.5]])
    assert.equal(view.toString(false), hash)
    assert.equal(helpers.getViewportInfo('#bad'), false)
    assert.equal('trackViewport' in gl, false)
})

// Give the browser a real origin for history and storage. Serve only local build
// artifacts and MapLibre's modules, including its worker. No tile server is needed.
async function serve(route) {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://map.test') {
        return route.abort()
    }
    if (url.pathname === '/') {
        return route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><div id="map" style="width:600px;height:400px"></div>' +
                '<script src="/map-track-pos.js"></script>'
        })
    }
    const file = url.pathname.slice(1)
    if (/^maplibre-gl(-shared|-worker)?\.mjs$/.test(file)) {
        const path = fileURLToPath(import.meta.resolve('maplibre-gl/dist/' + file))
        return route.fulfill({ path, contentType: 'text/javascript' })
    }
    if (file === 'map-track-pos.js' || file === 'map-track-pos.src.js') {
        return route.fulfill({ path: fileURLToPath(new URL('../dist/' + file, import.meta.url)) })
    }
    return route.abort()
}

function closeTo(actual, expected) {
    assert.equal(actual.length, expected.length)
    expected.forEach((value, i) => {
        assert.ok(Math.abs(actual[i] - value) < 1e-8, actual[i] + ' differs from ' + value)
    })
}

test('MapLibre WebGL', { timeout: 60000 }, async t => {
    const executablePath = process.env.CHROME_PATH || chromium.executablePath()
    let browser
    try {
        browser = await chromium.launch((process.env.CHROME_PATH || existsSync(executablePath))
            ? { executablePath }
            : { channel: 'chrome' })
    } catch (error) {
        if (process.env.npm_lifecycle_event === 'test' && !process.env.CHROME_PATH &&
            /distribution .* is not found|executable doesn't exist/i.test(error.message)) {
            return t.skip('Install Chrome or set CHROME_PATH and run npm run test:maplibre')
        }
        throw error
    }
    t.after(() => browser.close())

    async function openMap(t) {
        const page = await browser.newPage({ deviceScaleFactor: 2 })
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        t.after(async () => {
            await page.close()
            assert.deepEqual(errors, [])
        })
        await page.route('**/*', serve)
        await page.goto('http://map.test/?mode=gl#old&category=cafes')
        await createMap(page)
        return page
    }

    async function createMap(page) {
        await page.evaluate(async () => {
            const lib = await import('/maplibre-gl.mjs')
            const plugin = await import('/map-track-pos.src.js')
            const map = new lib.Map({
                container: 'map', center: [0, 0], zoom: 3, attributionControl: false,
                style: { version: 8, sources: {}, layers: [] }
            })
            await map.once('load')
            globalThis.fixture = { lib, plugin, map, helpers: plugin.createGLHelpers(lib) }
        })
    }

    await t.test('measures padded bounds across 180 degrees without moving the camera', async t => {
        const page = await openMap(t)
        const result = await page.evaluate(() => {
            const { lib, map } = globalThis.fixture
            const gl = globalThis.MapTrackPos.createGLHelpers(lib)
            map.jumpTo({ center: [179, 80], zoom: 4.25, padding: { left: 120, top: 20, right: 10, bottom: 5 } })
            const reference = map.getBounds().toArray().flat()
            map.jumpTo({ pitch: 30, bearing: 22 })
            let moves = 0
            map.on('moveend', () => ++moves)
            const bounds = gl.getStraightBounds(map)
            return { reference, actual: bounds.toArray().flat(), native: bounds instanceof lib.LngLatBounds, moves }
        })
        assert.equal(result.native, true)
        assert.equal(result.moves, 0)
        assert.ok(result.reference[2] > 180)
        closeTo(result.actual, result.reference)
    })

    await t.test('one tilted move saves once and the bounds link restores the original zoom', async t => {
        const page = await openMap(t)
        const result = await page.evaluate(() => {
            const { map, plugin, helpers } = globalThis.fixture
            let moves = 0
            let writes = 0
            const storage = globalThis.localStorage
            const original = globalThis.Storage.prototype.setItem
            globalThis.Storage.prototype.setItem = function (key, value) {
                if (key === 'city') {
                    ++writes
                }
                return original.call(this, key, value)
            }
            // Detach before an accidental feedback loop can block the browser.
            function countMoves() {
                if (++moves > 1) {
                    dispose()
                }
            }
            map.on('moveend', countMoves)
            const dispose = plugin.bindViewport(map, { restore: false, isCenterZoom: false, storageKey: 'city' })
            map.jumpTo({ center: [2, 51], zoom: 9, bearing: 15, pitch: 25 })
            map.off('moveend', countMoves)
            dispose()
            map.jumpTo({ center: [0, 0], zoom: 3, bearing: 0, pitch: 0 })
            helpers.applyViewport(map, globalThis.location.hash)
            return {
                moves, writes, stored: storage.getItem('city'),
                camera: [...map.getCenter().toArray(), map.getZoom(), map.getBearing(), map.getPitch()]
            }
        })
        assert.equal(result.moves, 1)
        assert.equal(result.writes, 1)
        const url = new URL(page.url())
        assert.equal(url.search, '?mode=gl')
        assert.match(url.hash, /x.+,15b,25p&category=cafes$/)
        assert.equal(url.hash, '#' + result.stored.split('|')[0] + '&category=cafes')
        closeTo(result.camera, [2, 51, 9, 15, 25])
    })

    await t.test('storage-only tracking survives reload and stops after disposal and removal', async t => {
        const page = await openMap(t)
        const initial = page.url()
        await page.evaluate(() => {
            const { map, plugin } = globalThis.fixture
            const dispose = plugin.bindViewport(map, { storageKey: 'local', noHashline: true })
            map.jumpTo({ center: [0, 40], zoom: 6.5, bearing: -15, pitch: 20 })
            dispose()
            map.jumpTo({ center: [1, 2], zoom: 3, bearing: 0, pitch: 0 })
        })
        assert.equal(page.url(), initial)
        await page.reload()
        await createMap(page)
        const result = await page.evaluate(() => {
            const { map, plugin } = globalThis.fixture
            plugin.bindViewport(map, { storageKey: 'local', noHashline: true })
            const view = [...map.getCenter().toArray(), map.getZoom(), map.getBearing(), map.getPitch()]
            map.remove()
            globalThis.localStorage.removeItem('local')
            globalThis.dispatchEvent(new Event('beforeunload'))
            return { view, stored: globalThis.localStorage.getItem('local') }
        })
        assert.equal(page.url(), initial)
        assert.equal(result.stored, null)
        closeTo(result.view, [0, 40, 6.5, -15, 20])
    })

    await t.test('manual GL tracking restores a bounds link on a narrower map', async t => {
        const page = await openMap(t)
        const result = await page.evaluate(() => {
            const { map, plugin } = globalThis.fixture
            const options = { storageKey: false, mode: 'bounds' }
            map.jumpTo({ center: [30, 50], zoom: 7.25 })
            const reference = map.getBounds().toArray()
            plugin.trackMapViewport(map, options)
            const saved = plugin.restoreMapViewport({}, options)
            map.getContainer().style.width = '300px'
            map.resize()
            plugin.bindViewport(map, { storageKey: false, isCenterZoom: false })
            return {
                expected: reference.flat(), saved: saved.bounds.flat(),
                pixels: reference.map(point => map.project(point)).flatMap(({ x, y }) => [x, y]),
                zoom: map.getZoom()
            }
        })
        closeTo(result.saved, result.expected)
        closeTo([result.zoom], [6.25])
        // Halving the width fits the original 600 × 400 area into a centered 300 × 200 strip.
        // Allow for subpixel rounding at the two edges instead of exact bounds.contains().
        closeTo(result.pixels, [0, 300, 300, 100])
    })
})
