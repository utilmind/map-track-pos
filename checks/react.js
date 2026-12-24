import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { useMapTrackPos } from 'map-track-pos/react';

function Tracker({ map, storageKey }) {
    useMapTrackPos(map, { storageKey });
    return null;
}

function makeMap() {
    return Object.assign(new EventEmitter(), {
        setView([lat, lng], zoom) {
            this.center = { lat, lng };
            this.zoom = zoom;
            this.emit('moveend');
        },

        getCenter() {
            return this.center;
        },

        getZoom() {
            return this.zoom;
        },
        getContainer: () => ({ offsetWidth: 600 })
    });
}

test('server rendering does not touch the DOM', () => {
    assert.equal(renderToString(createElement(Tracker, { map: makeMap() })), '');
});

test('Strict Mode, delayed map creation, replacement and unmount', async t => {
    const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.org/#0,0,3z&x=1' });
    globalThis.window = dom.window;
    globalThis.document = window.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    t.after(() => {
        dom.window.close();
        delete globalThis.window;
        delete globalThis.document;
        delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    });
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(document.querySelector('#root'));
    const render = (map, storageKey = 'city') => act(() => {
        root.render(createElement(StrictMode, null, createElement(Tracker, { map, storageKey })));
    });
    const first = makeMap();
    const second = makeMap();
    await render(first);
    assert.equal(first.listenerCount('moveend'), 1);
    assert.deepEqual(first.center, { lat: 0, lng: 0 });
    const save = first.listeners('moveend')[0];
    await render(first);
    assert.equal(first.listeners('moveend')[0], save);
    first.setView([50, 30], 9);
    assert.equal(window.location.hash, '#50,30,9z&x=1');
    await render(null);
    assert.equal(first.listenerCount('moveend'), 0);
    await render(second);
    assert.equal(second.zoom, 9);
    await render(second, 'other');
    second.setView([50, 30], 9);
    assert.match(window.localStorage.getItem('other'), /^50,30,9z/);
    await act(() => root.unmount());
    assert.equal(second.listenerCount('moveend'), 0);
    assert.equal(second.listenerCount('unload'), 0);
    first.setView([1, 2], 3);
    second.setView([4, 5], 6);
    window.dispatchEvent(new window.Event('beforeunload'));
    assert.equal(window.location.hash, '#50,30,9z&x=1');
});
