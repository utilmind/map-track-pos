/* global window, location */
import assert from 'node:assert/strict'
import test from 'node:test'
import { launchBrowser } from './browser.js'

test('leaflet-rotate with local scripts and no tile requests', async t => {
    const browser = await launchBrowser(t)
    if (!browser) {
        return
    }

    for (const [name, file] of [
        ['Leaflet 1', 'leaflet-v1/dist/leaflet.js'],
        ['Leaflet 2', 'leaflet/dist/leaflet-global.js']
    ]) {
        await t.test(name, async t => {
            const page = await browser.newPage()
            const errors = []
            page.on('pageerror', error => errors.push(error.message))
            t.after(async () => {
                await page.close()
                assert.deepEqual(errors, [])
            })
            await page.route('http://map.test/**', route => {
                const path = new URL(route.request().url()).pathname
                if (path === '/') {
                    return route.fulfill({ contentType: 'text/html', body: '<div id="map" style="width:800px;height:500px"></div>' })
                }
                if (path === '/leaflet-rotate.js' || path === '/map-track-pos.src.js') {
                    return route.fulfill({ path: 'dist' + path })
                }
                return route.abort()
            })
            await page.goto('http://map.test/')
            await page.addStyleTag({ path: 'node_modules/' + file.split('/')[0] + '/dist/leaflet.css' })
            await page.addScriptTag({ path: 'node_modules/' + file })
            await page.addScriptTag({ path: 'node_modules/leaflet-rotate/dist/leaflet-rotate.js' })
            await page.addScriptTag({ path: 'dist/map-track-pos.js' })
            await page.addScriptTag({ path: 'dist/map-track-pos.leaflet-rotate.js' })
            await page.evaluate(() => {
                const L = window.L
                window.makeMap = (rotate = true) => new (L.LeafletMap || L.Map)('map', {
                    rotate, rotateControl: false, zoomAnimation: false, zoomControl: false, attributionControl: false
                })
            })

            await t.test('restores the classic view and saves rotation without moveend', async () => {
                const initial = await page.evaluate(() => {
                    location.hash = '50,30,9z,45b,25p&filter=1'
                    const map = window.map = window.makeMap().restoreViewport()
                    const camera = [map.getCenter().lat, map.getCenter().lng, map.getZoom(), map.getBearing(), map.getPitch()]
                    camera.push(localStorage.getItem('map-pos').split('|')[0].endsWith(',45b,25p'))
                    map.setBearing(90)
                    map.setPitch(35)
                    return camera
                })
                assert.ok(Math.abs(initial[0] - 50) < 1e-9)
                assert.ok(Math.abs(initial[1] - 30) < 1e-9)
                assert.deepEqual(initial.slice(2), [9, 315, 25, true])
                await page.waitForFunction(() => location.hash.endsWith(',-90b,35p&filter=1'), null, { timeout: 3000 })
                const saved = await page.evaluate(() => {
                    window.map.remove()
                    const value = localStorage.getItem('map-pos').split('|')[0]
                    const map = window.makeMap().restoreViewport(null, { noHashline: true, track: false })
                    const camera = [map.getBearing(), map.getPitch()]
                    map.setBearing(180)
                    map.fire('moveend')
                    window.map = map
                    return { camera, value }
                })
                assert.deepEqual(saved.camera, [90, 35])
                assert.ok(saved.value.endsWith(',9z,-90b,35p'))
                await page.waitForTimeout(200)
                assert.equal(await page.evaluate(() => localStorage.getItem('map-pos').split('|')[0]), saved.value)
                await page.evaluate(() => window.map.remove())
            })

            await t.test('reports signed GL headings across north and south', async () => {
                const headings = await page.evaluate(() => {
                    const map = window.makeMap().setView([50, 30], 9)
                    const values = [0, 45, 180, 181, 315, 360, -90].map(angle => {
                        map.setBearing(angle)
                        return map.getViewportInfo().bearing
                    })
                    map.remove()
                    return values
                })
                assert.deepEqual(headings, [0, -45, -180, 179, 45, 0, 90])
            })

            await t.test('ES modules preserve the zoom through repeated tilted bounds round trips', async () => {
                const cameras = await page.evaluate(async () => {
                    const { installLeafletRotate } = await import('/leaflet-rotate.js')
                    const { bindViewport } = await import('/map-track-pos.src.js')
                    installLeafletRotate(window.L)
                    localStorage.clear()
                    location.hash = '50,30,9z,45b,25p'
                    const result = []
                    for (let i = 0; i < 3; ++i) {
                        const map = window.makeMap()
                        const stop = bindViewport(map, { isCenterZoom: false, storageKey: false })
                        const changes = []
                        map.on('rotate pitch', event => changes.push(event.type))
                        map.fire('moveend')
                        result.push([map.getZoom(), map.getBearing(), map.getPitch(), changes, location.hash])
                        stop()
                        map.remove()
                    }
                    return result
                })
                for (const [zoom, bearing, pitch, events, hash] of cameras) {
                    assert.deepEqual([zoom, bearing, pitch, events], [9, 315, 25, []])
                    assert.match(hash, /x.*?,45b,25p$/)
                }
            })

            await t.test('stores pitch alone with no hash and detaches on unload', async () => {
                await page.evaluate(() => {
                    localStorage.clear()
                    location.hash = 'filter=1'
                    const map = window.map = window.makeMap().setView([1, 2], 7)
                    window.MapTrackPos.bindViewport(map, { noHashline: true, storageKey: 'private' })
                    map.setPitch(25)
                })
                await page.waitForFunction(() => localStorage.getItem('private')?.includes(',7z,25p|'), null, { timeout: 3000 })
                const value = await page.evaluate(() => {
                    const stored = localStorage.getItem('private')
                    window.map.setBearing(90)
                    window.map.remove()
                    return stored
                })
                await page.waitForTimeout(200)
                assert.equal(await page.evaluate(() => localStorage.getItem('private')), value)
                assert.equal(new URL(page.url()).hash, '#filter=1')
            })

            await t.test('resets zero angles, cancels deferred writes and leaves flat maps alone', async () => {
                const angles = await page.evaluate(() => {
                    localStorage.clear()
                    location.hash = '0,0,5z'
                    const map = window.makeMap().setView([1, 2], 3)
                    map.setBearing(45)
                    map.setPitch(25)
                    const stop = window.MapTrackPos.bindViewport(map)
                    const result = [map.getBearing(), map.getPitch()]
                    map.setPitch(40)
                    stop()
                    map.setBearing(30)
                    window.map = map
                    return result
                })
                assert.deepEqual(angles, [0, 0])
                await page.waitForTimeout(200)
                assert.equal(await page.evaluate(() => localStorage.length), 0)
                assert.equal(new URL(page.url()).hash, '#0,0,5z')
                const flat = await page.evaluate(() => {
                    window.map.remove()
                    location.hash = '50,30,9z,45b,25p'
                    const map = window.makeMap(false).restoreViewport()
                    map.setView([40, 20], 8)
                    map.remove()
                    return location.hash
                })
                assert.equal(flat, '#40,20,8z')
            })
        })
    }
})
