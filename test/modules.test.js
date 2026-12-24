import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { bindViewport, installLeaflet, installMapbox } from 'map-track-pos';

test('ES module imports without browser globals or automatic registration', () => {
    assert.equal(typeof window, 'undefined');
    assert.equal(typeof globalThis.MapTrackPos, 'undefined');
    assert.equal(typeof installLeaflet, 'function');
    assert.equal(typeof installMapbox, 'function');
});

test('bindViewport restores Mapbox bounds without a global library and cleans up', t => {
    const location = new URL('https://example.org/#50,30x49,29,25b,35p&x=1');
    const events = new EventEmitter();
    globalThis.window = {
        location,
        history: { replaceState: (_state, _title, url) => { location.href = url; } },
        addEventListener: events.on.bind(events),
        removeEventListener: events.off.bind(events)
    };
    t.after(() => { delete globalThis.window; });
    const map = Object.assign(new EventEmitter(), {
        fitBounds(bounds) { this.bounds = bounds; },
        jumpTo(camera) { this.camera = camera; },
        getCenter: () => ({ lat: 0, lng: 0 }),
        getZoom: () => 3,
        getBearing: () => 25,
        getPitch: () => 35,
        getContainer: () => ({ offsetWidth: 500 })
    });
    const dispose = bindViewport(map, { storageKey: false });
    assert.deepEqual(map.bounds, [[29, 49], [30, 50]]);
    assert.deepEqual(map.camera, { bearing: 25, pitch: 35 });
    map.emit('moveend');
    assert.equal(location.hash, '#0,0,3z,25b,35p&x=1');
    map.emit('remove');
    assert.equal(map.listenerCount('moveend'), 0);
    assert.equal(events.listenerCount('beforeunload'), 0);
    dispose();
});
