'use strict';

const tabs = [...document.querySelectorAll('[role=tab]')];
const panels = [...document.querySelectorAll('[role=tabpanel]')];
const hashField = document.querySelector('#hash');
const errorBox = document.querySelector('#error');
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const home = { lat: 50.4501, lng: 30.5234, zoom: 12 };
let leaflet, mapbox, active;
let view = home;

// Use Leaflet's 256 px world at zoom zero as the common scale.
// Mapbox GL starts at 512 px, so its equivalent zoom is one less.
function readView() {
    const map = active === 'leaflet' ? leaflet : mapbox;
    const { lat, lng } = map.getCenter();
    return { lat, lng, zoom: map.getZoom() + (map === mapbox ? 1 : 0) };
}

function showHash() {
    hashField.value = location.hash;
}

function saveMapbox() {
    if (active !== 'mapbox') return;
    mapboxgl.trackViewport(mapbox, true, false);
    showHash();
}

function openLeaflet(initial) {
    if (!leaflet) {
        leaflet = L.map('leaflet-map', { zoomSnap: 0, minZoom: 1, maxZoom: 19 });
        L.tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(leaflet);
        leaflet.restoreViewport(home, { storageKey: false, animate: false });
        leaflet.on('moveend', () => {
            if (active === 'leaflet') showHash();
        });
    }
    if (!initial) {
        leaflet.invalidateSize({ pan: false });
        // Reset the center directly to avoid rounding a pan to whole pixels.
        leaflet.setView([view.lat, view.lng], view.zoom, { reset: true, animate: false });
    }
}

function openMapbox(initial) {
    const camera = { center: [view.lng, view.lat], zoom: view.zoom - 1 };
    if (!mapbox) {
        const start = initial ? mapboxgl.restoreViewport(camera, true, false) : camera;
        mapbox = new mapboxgl.Map({
            container: 'mapbox-map',
            style: {
                version: 8,
                sources: { osm: { type: 'raster', tiles: [tiles], tileSize: 256, maxzoom: 19, attribution } },
                layers: [{ id: 'osm', type: 'raster', source: 'osm' }]
            },
            minZoom: 0,
            maxZoom: 18,
            ...start
        });
        mapbox.addControl(new mapboxgl.NavigationControl());
        mapbox.on('moveend', saveMapbox);
        window.addEventListener('beforeunload', saveMapbox);
    }
    mapbox.resize();
    if (!initial) mapbox.jumpTo(camera);
    saveMapbox();
}

function activate(engine, initial = false) {
    if (active === engine) return;
    if (active) {
        const previous = active === 'leaflet' ? leaflet : mapbox;
        previous.stop();
        view = readView();
    }
    active = engine;
    // Hide the old container before resizing the new one. The Leaflet plugin
    // ignores zero-width containers, including on delayed moveend and unload.
    tabs.forEach((tab, index) => {
        const selected = tab.id === engine;
        panels[index].hidden = !selected;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
    });
    errorBox.hidden = true;
    try {
        if (engine === 'leaflet') openLeaflet(initial);
        else openMapbox(initial);
    } catch (error) {
        console.error(error);
        errorBox.textContent = 'Could not open ' + (engine === 'leaflet' ? 'Leaflet.' : 'Mapbox GL JS. Check WebGL support.') +
            ' Check your connection or try the other tab.';
        errorBox.hidden = false;
        active = null;
        return;
    }

    // A returning map may still have its last view cached. Publish it even
    // when the plugin correctly skips a duplicate moveend for that map.
    const info = engine === 'leaflet' ? leaflet.getViewportInfo() : mapboxgl.getViewportInfo(mapbox);
    const url = new URL(location.href);
    url.searchParams.set('engine', engine);
    const suffix = url.hash.indexOf('&');
    url.hash = info.toString() + (suffix < 0 ? '' : url.hash.slice(suffix));
    history.replaceState(history.state, '', url);
    showHash();
}

tabs.forEach((tab, index) => {
    tab.onclick = () => activate(tab.id);
    tab.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index];
        next.focus();
        next.click();
    };
});

document.querySelector('#reset').onclick = () => {
    if (active === 'leaflet') leaflet.setView([home.lat, home.lng], home.zoom, { reset: true, animate: false });
    if (active === 'mapbox') mapbox.jumpTo({ center: [home.lng, home.lat], zoom: home.zoom - 1, bearing: 0, pitch: 0 });
};

const copy = document.querySelector('#copy');
let timer;
copy.onclick = async () => {
    clearTimeout(timer);
    try {
        await navigator.clipboard.writeText(location.href);
        copy.textContent = 'Copied!';
    } catch {
        window.prompt('Copy this link', location.href);
    }
    timer = setTimeout(() => { copy.textContent = 'Copy link'; }, 1600);
};

activate(new URL(location.href).searchParams.get('engine') === 'mapbox' ? 'mapbox' : 'leaflet', true);
