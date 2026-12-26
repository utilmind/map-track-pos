import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { bindViewport, createGLHelpers, installLeaflet, installMapbox, restoreMapViewport, trackMapViewport } from 'map-track-pos'

test('ES module imports without browser globals or automatic registration', () => {
    assert.equal(typeof window, 'undefined')
    assert.equal(typeof globalThis.MapTrackPos, 'undefined')
    assert.equal(typeof installLeaflet, 'function')
    assert.equal(typeof installMapbox, 'function')
})

class Bounds {
    constructor(coords) {
        this.coords = coords
    }

    toArray() {
        return this.coords
    }
}

test('GL helpers keep native bounds separate without extending read-only modules', () => {
    const module = Object.freeze({ LngLatBounds: Bounds })
    const helpers = createGLHelpers(module)
    const classic = { LngLatBounds: class extends Bounds {} }
    installMapbox(classic)
    const hash = '#50,30x49,29,25b,35p'
    const { getViewportInfo } = helpers
    const parsed = getViewportInfo(hash)
    assert.equal(parsed.bounds.constructor, Bounds)
    assert.equal(classic.getViewportInfo(hash).bounds.constructor, classic.LngLatBounds)
    assert.deepEqual(parsed.bounds.toArray(), [[29, 49], [30, 50]])
    assert.equal(parsed.toString(false), hash.slice(1))
    assert.equal(getViewportInfo('bad'), false)
    assert.deepEqual(Object.keys(module), ['LngLatBounds'])
})

test('GL helpers fit saved north-up bounds before applying orientation and leave ordinary bounds alone', () => {
    const helpers = createGLHelpers({ LngLatBounds: Bounds })
    const calls = []
    const map = {
        cameraForBounds(bounds) {
            assert.ok(bounds instanceof Bounds)
            calls.push('measure')
            return { center: [2, 51], zoom: 9, bearing: 0 }
        },

        easeTo(camera) {
            calls.push('move')
            assert.deepEqual(camera.center, [2, 51])
            assert.equal(camera.zoom, 9)
            assert.equal(camera.bearing, 15)
            assert.equal(camera.pitch, 25)
            assert.equal(camera.animate, false)
        },

        fitBounds() {
            calls.push('fit')
        }
    }
    helpers.applyViewport(map, '#52,3x50,1,15b,25p')
    helpers.applyViewport(map, { bounds: [[1, 50], [3, 52]], bearing: 15 })
    assert.deepEqual(calls, ['measure', 'move', 'fit'])
})

test('bindViewport restores Mapbox bounds without a global library and cleans up', t => {
    const location = new URL('https://example.org/#50,30x49,29,25b,35p&x=1')
    const events = new EventEmitter()
    globalThis.window = {
        location,
        history: { replaceState: (_state, _title, url) => { location.href = url } },
        addEventListener: events.on.bind(events),
        removeEventListener: events.off.bind(events)
    }
    t.after(() => {
        delete globalThis.window
    })
    const map = Object.assign(new EventEmitter(), {
        fitBounds(bounds) {
            this.bounds = bounds
        },

        jumpTo(camera) {
            this.camera = camera
        },
        getCenter: () => ({ lat: 0, lng: 0 }),
        getZoom: () => 3,
        getBearing: () => 25,
        getPitch: () => 35,
        getContainer: () => ({ offsetWidth: 500 })
    })
    const dispose = bindViewport(map, { storageKey: false })
    assert.deepEqual(map.bounds, [[29, 49], [30, 50]])
    assert.deepEqual(map.camera, { bearing: 25, pitch: 35 })
    map.emit('moveend')
    assert.equal(location.hash, '#0,0,3z,25b,35p&x=1')
    map.emit('remove')
    assert.equal(map.listenerCount('moveend'), 0)
    assert.equal(events.listenerCount('beforeunload'), 0)
    dispose()
})

test('manual Mapbox restoration falls back to the other valid source and preserves filters', t => {
    const defaults = { center: [0, 1], zoom: 5 }
    assert.deepEqual(restoreMapViewport(defaults), defaults)
    const location = new URL('https://example.org/?q=1#1,540,3z,5p,10b&filter=yes')
    let stored = 'bad|' + Date.now()
    globalThis.window = {
        location, localStorage: { getItem: () => stored },
        history: { replaceState: (_, __, url) => { location.href = url } }
    }
    t.after(() => {
        delete globalThis.window
    })
    assert.deepEqual(restoreMapViewport(defaults), { center: [-180, 1], zoom: 3, pitch: 5, bearing: 10 })
    location.hash = '#invalid&filter=yes'
    stored = '50,30x48,28|1'
    assert.deepEqual(restoreMapViewport(defaults).bounds, [[28, 48], [30, 50]])
    assert.equal(location.hash, '#50,30x48,28&filter=yes')
    trackMapViewport({ getContainer: () => null })
})
