const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const vm = require('node:vm')

const file = 'map-track-pos.js'
const source = readFileSync(join(__dirname, '..', 'dist', file), 'utf8')

function browser(hash = '', version = 1) {
    const storage = new Map()
    const handlers = new Map()
    const location = new URL('https://example.org/demo/?filter=1' + hash)
    const history = {
        state: { route: 42 },

        replaceState(state, title, url) {
            this.state = state
            location.href = url
        }
    }
    class LeafletMap {
        static include(methods) {
            Object.assign(this.prototype, methods)
        }
        events = new Map()

        on(name, fn) {
            this.events.set(name, fn)
        }

        once(name, fn) {
            this.on(name, fn)
        }

        off(name) {
            this.events.delete(name)
        }

        setView([lat, lng], zoom) {
            this.center = { lat, lng }
            this.zoom = zoom
            this.events.get('moveend')?.()
            return this
        }

        fitBounds(bounds) {
            this.bounds = bounds
            return this
        }

        getCenter() {
            return this.center
        }

        getZoom() {
            return this.zoom
        }

        getContainer() {
            return { offsetWidth: 640 }
        }
    }
    const L = { [version === 1 ? 'Map' : 'LeafletMap']: LeafletMap, LatLngBounds: class {} }
    const mapboxgl = {
        LngLatBounds: class {
            constructor(coords) {
                this.coords = coords
            }

            toArray() {
                return this.coords
            }
        }
    }
    const context = {
        location, history, mapboxgl,
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value)
        },
        addEventListener: (key, fn) => handlers.set(key, fn),
        removeEventListener: key => handlers.delete(key)
    }
    context.window = context
    if (version === 1) {
        context.L = L
    }
    vm.runInNewContext(source, context)
    if (version === 2) {
        context.MapTrackPos.installLeaflet(L)
    }
    return { map: new LeafletMap(), api: mapboxgl, location, history, storage, handlers, context }
}

for (const version of [1, 2]) {
    test('Leaflet ' + version + ' restores zeros, tracks movement and removes listeners', () => {
        const { map, location, handlers } = browser('#0,0,0z', version)
        assert.equal(map.restoreViewport([1, 2, 3]), map)
        assert.equal(map._viewRestored, 'hash')
        assert.equal(map.zoom, 0)
        map.setView([0, 17], 4.5)
        assert.equal(location.hash, '#0,17,4.5z')
        map.events.get('unload')()
        assert.equal(handlers.size, 0)
        assert.equal(map.events.has('moveend'), false)
    })

    test('Leaflet ' + version + ' restores NW/SE bounds without tracking', () => {
        const { map, location } = browser('#0,0x-12,3&x=y', version)
        map.restoreViewport([1, 2, 3], { track: false })
        assert.equal(JSON.stringify(map.bounds), '[[0,0],[-12,3]]')
        map.setView([10, 20], 8)
        assert.equal(location.hash, '#0,0x-12,3&x=y')
    })
}

test('Leaflet falls back when saved bounds are rejected and storage is read-only', () => {
    const { map, context, storage } = browser()
    storage.set('city', '51,29x49,31|1')
    map.fitBounds = () => {
        throw new Error('Rejected bounds')
    }
    context.localStorage.removeItem = () => {
        throw new Error('Storage is read-only')
    }

    map.restoreViewport([12, 34, 5], { storageKey: 'city', noHashline: true, track: false })
    assert.equal(map._viewRestored, false)
    assert.deepEqual(map.center, { lat: 12, lng: 34 })
    assert.equal(map.zoom, 5)
})

test('preserves router state, query and FormSaver suffix', () => {
    const { map, history, location } = browser('#1,2,3z&filter=a%20b&x=1')
    map.restoreViewport([4, 5, 6]).setView([10, 20], 4)
    assert.deepEqual(history.state, { route: 42 })
    assert.equal(location.href, 'https://example.org/demo/?filter=1#10,20,4z&filter=a%20b&x=1')
})

test('Mapbox accepts escaped commas, zero bearing, pitch and zoom zero', () => {
    const { api } = browser()
    let camera
    api.applyViewport({
        easeTo(view) {
            camera = view
        }
    }, '#0%2C0%2c0Z,0b,35p&filter=x')
    assert.deepEqual([...camera.center], [0, 0])
    assert.equal(camera.zoom, 0)
    assert.equal(camera.pitch, 35)
    assert.equal(camera.toString(), '0,0,0z,35p')
})

test('Mapbox serializes both current and restored NE/SW bounds', () => {
    const { api, map } = browser()
    const hash = '0,20x-15,0'
    const restored = api.getViewportInfo(hash)
    assert.equal(restored.toString(), hash)
    map.setView([0, 0], 0)
    map.getPitch = map.getBearing = () => 0
    map.getBounds = () => restored.bounds
    const current = api.getViewportInfo(map, true)
    assert.equal(current.toString(), hash)
    assert.equal(current.toString(true), '0,0,0z')
})

test('invalid tokens and out-of-range latitudes fall back without throwing', () => {
    const { api } = browser()
    for (const s of ['#', '1,no,3z', '1,,3z', '1,2,', ',2,3z', '87,1,2z', '1,2,NaNz',
        '1,2,Infinityz', '1,2,3z,', '1,2,3z,oops', '1,2x3x4,5', '1,2x,5', '1,2x-90,5',
        '1,2,3z,2b,3p,4p', '1,1e999,3z', '1,2,3z,4p,5b']) {
        assert.equal(api.getViewportInfo(s), false, s)
    }
})

test('longitudes wrap across multiple worlds and retain boundary values', () => {
    const { api } = browser()
    for (const [input, expected] of [[360, 0], [-720, 0], [730, 10], [-730, -10], [181, -179], [-180, -180], [180, 180]]) {
        assert.equal(api.getViewportInfo('1,' + input + ',2z').lng, expected)
    }
})

test('recent storage takes precedence, older storage yields to the URL', () => {
    const { api, storage, location } = browser('#10,20,3z')
    storage.set('saved', '50,30,12z|' + Date.now())
    assert.equal(api.restoreViewport({}, true, 'saved').restored, 'storage')
    location.hash = '#10,20,3z'
    storage.set('saved', '50,30,12z|1')
    assert.equal(api.restoreViewport({}, true, 'saved').lat, 10)
})

test('storage-only mode and unavailable storage', () => {
    const { map, location, storage, context, api } = browser('#10,20,3z')
    map.restoreViewport([1, 2, 3], { noHashline: true })
    assert.match(storage.get('map-pos'), /^1,2,3z\|\d+$/)
    assert.equal(location.hash, '#10,20,3z')
    Object.defineProperty(context, 'localStorage', { get() {
        throw Error('blocked')
    } })
    assert.equal(api.restoreViewport({}, true, 'custom').restored, 'hash')
    map.setView([10, 20], 5)
})

test('zero coordinates work in the human-readable formatter', () => {
    assert.match(browser().api.latLngToStr({ lat: 0, lng: 0 }), /^0°[NS] \/ 0°[EW]$/)
})

test('coordinate labels preserve rounding, hemisphere and optional number styling', () => {
    const { api, map } = browser()
    assert.equal(api.latLngToStr([-12.3456, 45.5]), '12.346°S / 45.5°E')
    assert.equal(map.latLngToStr({ lat: 12, lng: -45 }, 'coord'),
        '<span class="coord">12</span>°N / <span class="coord">45</span>°W')
})

test('incomplete camera values never serialize undefined into a URL', () => {
    const { api } = browser()
    const center = api.getViewportInfo('0,0,0z')
    delete center.zoom
    assert.equal(center.toString(), undefined)

    const bounds = api.getViewportInfo('1,2x0,0')
    delete bounds.lngSW
    assert.equal(bounds.toString(), '1,2x0,0')
    delete bounds.slngSW
    assert.equal(bounds.toString(), undefined)
})

test('malformed hashes use defaults and empty hashes restore storage', () => {
    const { api, storage, location } = browser('#11,22,3z')
    storage.set('map-pos', '50,30,12z|1')
    assert.equal(api.restoreViewport({}).lat, 11)
    location.hash = '#bad,22,3z'
    const fallback = { center: [2, 1], zoom: 8 }
    assert.equal(api.restoreViewport(fallback), fallback)
    location.hash = ''
    assert.equal(api.restoreViewport(fallback).lat, 50)
})

test('hidden maps do not write and a blocked storage backend leaves URL tracking usable', () => {
    const { api, map, location, context } = browser()
    map.setView([51, 0], 8)
    map.getPitch = map.getBearing = () => 0
    map.getContainer = () => ({ offsetWidth: 0 })
    api.trackViewport(map)
    assert.equal(location.hash, '')
    delete map.getContainer
    Object.defineProperty(context, 'localStorage', { get() {
        throw Error('blocked')
    } })
    assert.equal(api.restoreViewport(null, true, '1,2,3z'), null)
    api.trackViewport(map)
    assert.equal(location.hash, '#51,0,8z')
})

test('legacy camera strings with optional tags and scientific notation round-trip', () => {
    const { api } = browser()
    for (const s of ['50.45,30.52,12z', '0,0,0z', '-1e-7,2.5,3.25z,40p',
        '51,3,12z,-25b', '50,30x40,20,25b,30p']) {
        assert.equal(api.getViewportInfo('#' + s + '&extra=x').toString(), s)
    }
})

test('Mapbox ignores malformed input instead of moving the camera', () => {
    const { api } = browser()
    api.applyViewport({ easeTo: assert.fail, fitBounds: assert.fail }, '1,2,')
})

test('legacy Leaflet arguments retain zoom, storageName and restoration status', () => {
    const { map, storage } = browser()
    assert.equal(map.isViewportRestored, false)
    map.restoreViewport([50, 30], 12, { storageName: 'old-map' })
    assert.equal(map.zoom, 12)
    assert.match(storage.get('old-map'), /^50,30,12z\|/)
    assert.equal(storage.has('map-pos'), false)

    const legacy = browser()
    legacy.storage.set('old-map', '41,12,9z')
    legacy.map.restoreViewport([50, 30], 12, { storageName: 'old-map' })
    assert.equal(legacy.map.isViewportRestored, 'storage')
    assert.equal(legacy.map.zoom, 9)
})

test('legacy two-argument calls and explicit storageKey overrides', () => {
    const { map } = browser()
    map.restoreViewport([1, 2], 7)
    assert.equal(map.zoom, 7)
    const current = browser()
    current.map.restoreViewport([5, 6, 8], { storageKey: false, storageName: 'ignored' })
    assert.equal(current.storage.size, 0)
})

test('Mapbox applies bounds immediately with the saved orientation by default', () => {
    const { api } = browser()
    let camera
    const map = { fitBounds(bounds, options) {
        camera = options
    } }
    api.applyViewport(map, '50,30x49,29,25b,35p')
    assert.equal(camera.animate, false)
    assert.equal(camera.bearing, 25)
    assert.equal(camera.pitch, 35)
})
