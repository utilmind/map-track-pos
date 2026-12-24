import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import { bindViewport, installLeaflet } from 'map-track-pos';

// Both libraries inspect the DOM at import time. No tiles or network access are needed.
const dom = new JSDOM('', { url: 'https://example.org/map/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = window.document;
const browserFunctions = ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'];
for (const name of browserFunctions) {
    globalThis[name] = window[name].bind(window);
}

const leaflet1 = (await import('leaflet-v1')).default;
const leaflet2 = await import('leaflet');

after(() => {
    window.close();
    for (const name of browserFunctions) {
        delete globalThis[name];
    }
    delete globalThis.document;
    delete globalThis.window;
});

beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/map/');
});

function createContainer(t) {
    const container = document.createElement('div');
    document.body.append(container);
    t.after(() => container.remove());

    // jsdom has no layout engine. Leaflet reads client size and the plugin checks visibility.
    Object.defineProperties(container, {
        clientWidth: { value: 800 },
        clientHeight: { value: 500 },
        offsetWidth: { value: 800 }
    });
    return container;
}

for (const [name, api, MapClass] of [
    ['Leaflet 1', leaflet1, leaflet1.Map],
    ['Leaflet 2', leaflet2, leaflet2.LeafletMap]
]) {
    installLeaflet(api);

    function createMap(container) {
        return new MapClass(container, {
            zoomControl: false,
            attributionControl: false,
            zoomAnimation: false,
            trackResize: false
        });
    }

    test(name + ' restores a link, tracks moves and reopens the saved view', t => {
        const container = createContainer(t);
        window.location.hash = '50,30,9z&category=cafes';
        const map = createMap(container).restoreViewport([1, 2, 3]);
        assert.equal(map._viewRestored, 'hash');
        assert.ok(map.getCenter().equals([50, 30]));
        assert.equal(map.getZoom(), 9);

        map.setView([48, 12], 7, { animate: false });
        assert.equal(window.location.hash, '#48,12,7z&category=cafes');
        assert.match(window.localStorage.getItem('map-pos'), /^48,12,7z\|\d+$/);
        map.remove();

        window.location.hash = '';
        const next = createMap(container).restoreViewport([1, 2, 3]);
        assert.equal(next._viewRestored, 'storage');
        assert.ok(next.getCenter().equals([48, 12]));
        assert.equal(next.getZoom(), 7);
        next.remove();
    });

    test(name + ' fits both saved corners and honors track: false', t => {
        const hash = '#51,29x49,31&filter=1';
        window.location.hash = hash;
        const map = createMap(createContainer(t)).restoreViewport([0, 0, 1], {
            isCenterZoom: false, track: false
        });
        assert.ok(map.getBounds().contains([51, 29]));
        assert.ok(map.getBounds().contains([49, 31]));
        assert.ok(map.getZoom() > 1);
        map.setView([42, 11], 8, { animate: false });
        assert.equal(window.location.hash, hash);
        assert.equal(window.localStorage.length, 0);
        map.remove();
    });

    test(name + ' saves the actual northwest and southeast corners after zooming', t => {
        const map = createMap(createContainer(t)).restoreViewport([50, 30, 6], {
            isCenterZoom: false, storageKey: 'area'
        });
        map.setZoom(9, { animate: false });
        const bounds = map.getBounds();
        const northwest = bounds.getNorthWest();
        const southeast = bounds.getSouthEast();
        const expected = northwest.lat + ',' + northwest.lng + 'x' + southeast.lat + ',' + southeast.lng;
        assert.equal(window.location.hash, '#' + expected);
        assert.equal(window.localStorage.getItem('area').split('|')[0], expected);
        map.remove();
    });

    test(name + ' detaches tracking when removed or explicitly disposed', t => {
        const container = createContainer(t);
        const map = createMap(container).restoreViewport([1, 2, 3]);
        map.remove();

        // A removed map must no longer be queried by either event handler.
        const read = t.mock.method(map, 'getCenter');
        window.dispatchEvent(new window.Event('beforeunload'));
        map.fire('moveend');
        assert.equal(read.mock.callCount(), 0);

        window.location.hash = '#5,6,7z';
        window.localStorage.clear();

        const next = createMap(container).setView([1, 2], 3);
        const dispose = bindViewport(next);
        assert.ok(next.getCenter().equals([5, 6]));
        assert.equal(next.getZoom(), 7);
        next.setView([2, 3], 8, { animate: false });
        assert.equal(window.location.hash, '#2,3,8z');
        dispose();
        next.setView([4, 5], 9, { animate: false });
        window.dispatchEvent(new window.Event('beforeunload'));
        assert.equal(window.location.hash, '#2,3,8z');
        next.remove();
    });
}
