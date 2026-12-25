'use strict';

const tabs = [...document.querySelectorAll('[role=tab]')];
const panels = [...document.querySelectorAll('[role=tabpanel]')];
const stage = document.querySelector('.stage');
const hashField = document.querySelector('#hash');
const errorBox = document.querySelector('#error');
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const home = { lat: 50.4501, lng: 30.5234, zoom: 12 };
const leafletMaps = new Map();
let mapbox, active;
let restoredBounds = false;
let view = home;
const formats = document.querySelectorAll('input[name="format"]');
let isCenterZoom = !location.hash.split('&', 1)[0].includes('x');
let publishing = false;

function updateFormat() {
    stage.classList.toggle('bounds', !isCenterZoom);
    formats[0].checked = isCenterZoom;
    formats[1].checked = !isCenterZoom;
    document.querySelector('#hint').textContent = isCenterZoom
        ? 'Reopen the link to restore the same center and zoom.'
        : 'Open the link on a different screen to fit the saved area.';
}

formats.forEach(input => input.onchange = () => {
    isCenterZoom = input.value === 'center';
    updateFormat();
    publish();
});
updateFormat();

// Use Leaflet's 256 px world at zoom zero as the common scale.
// Mapbox GL starts at 512 px, so its equivalent zoom is one less.
function readView() {
    const map = active === 'mapbox' ? mapbox : leafletMaps.get(active);
    const { lat, lng } = map.getCenter();
    return { lat, lng, zoom: map.getZoom() + (map === mapbox ? 1 : 0) };
}

// The plugin's automatic Leaflet handler captures its mode on initialization.
// Serialize on moveend instead so the format can change at runtime.
function publish() {
    if (!active || publishing) {
        return;
    }
    // Measuring straight bounds in Mapbox can itself trigger moveend.
    publishing = true;
    try {
        const info = active === 'mapbox'
            ? mapboxgl.getViewportInfo(mapbox, isCenterZoom ? 0 : -1)
            : leafletMaps.get(active).getViewportInfo(!isCenterZoom);
        const serialized = info.toString(isCenterZoom);
        if (!serialized) {
            return;
        }
        const url = new URL(location.href);
        url.searchParams.set('engine', active);
        const suffix = url.hash.indexOf('&');
        url.hash = serialized + (suffix < 0 ? '' : url.hash.slice(suffix));
        if (url.href !== location.href) {
            history.replaceState(history.state, '', url);
        }
        hashField.value = location.hash;
    } finally {
        publishing = false;
    }
}

function openLeaflet(engine, api, initial) {
    let leaflet = leafletMaps.get(engine);
    if (!leaflet) {
        const MapClass = api.LeafletMap || api.Map;
        leaflet = new MapClass(engine + '-map', { zoomSnap: 0, minZoom: 1, maxZoom: 19 });
        leaflet.attributionControl.setPosition('bottomleft');
        new api.TileLayer(tiles, { attribution, maxZoom: 19 }).addTo(leaflet);
        if (initial) {
            leaflet.restoreViewport(home, {
                storageKey: false, track: false, animate: false, isCenterZoom,
                padding: isCenterZoom ? [0, 0] : [1, 1]
            });
            restoredBounds = !isCenterZoom && leaflet._viewRestored === 'hash';
        }
        leafletMaps.set(engine, leaflet);
        leaflet.on('moveend', () => {
            if (active === engine) {
                publish();
            }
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
        const start = initial ? mapboxgl.restoreViewport(camera, isCenterZoom, false) : camera;
        mapbox = new mapboxgl.Map({
            container: 'mapbox-map',
            style: {
                version: 8,
                sources: { osm: { type: 'raster', tiles: [tiles], tileSize: 256, maxzoom: 19, attribution } },
                layers: [{ id: 'osm', type: 'raster', source: 'osm' }]
            },
            minZoom: 0,
            maxZoom: 18,
            ...(start.bounds ? camera : start)
        });
        mapbox.addControl(new mapboxgl.NavigationControl());
        if (start.bounds) {
            restoredBounds = true;
            mapbox.fitBounds(start.bounds, { animate: false });
            mapbox.jumpTo({ bearing: start.bearing, pitch: start.pitch });
        }
        mapbox.on('moveend', () => {
            if (active === 'mapbox') {
                publish();
            }
        });
    }
    mapbox.resize();
    if (!initial) {
        mapbox.jumpTo(camera);
    }
}

let leaflet2;
let requested;
async function activate(engine, initial = false) {
    requested = engine;
    if (engine === 'leaflet2' && !leaflet2) {
        try {
            const api = await import('https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.js');
            MapTrackPos.installLeaflet(api);
            leaflet2 = api;
        } catch (error) {
            console.error(error);
        }
        if (requested !== engine) {
            return;
        }
    }
    if (active === engine) {
        return;
    }
    if (active) {
        const previous = active === 'mapbox' ? mapbox : leafletMaps.get(active);
        previous.stop();
        view = readView();
    }
    active = engine;
    document.querySelector('#css-leaflet2').disabled = engine !== 'leaflet2';
    document.querySelector('#css-leaflet').disabled = engine !== 'leaflet';
    stage.dataset.engine = engine;
    tabs.forEach((tab, index) => {
        const selected = tab.id === engine;
        panels[index].hidden = !selected;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
    });
    errorBox.hidden = true;
    try {
        if (engine === 'mapbox') {
            openMapbox(initial);
        } else {
            openLeaflet(engine, engine === 'leaflet2' ? leaflet2 : L, initial);
        }
    } catch (error) {
        console.error(error);
        errorBox.textContent = 'Could not open ' + (engine !== 'mapbox' ? 'Leaflet.' : 'Mapbox GL JS. Check WebGL support.') +
            ' Check your connection or try the other tab.';
        errorBox.hidden = false;
        active = null;
        return;
    }

    // Fitting a different aspect ratio reveals extra ground. Keep the original
    // bounds link until the user actually changes the view.
    if (initial && restoredBounds) {
        hashField.value = location.hash;
    } else {
        publish();
    }
}

tabs.forEach((tab, index) => {
    tab.onclick = () => activate(tab.id);
    tab.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return;
        }
        event.preventDefault();
        const offset = event.key === 'ArrowLeft' ? -1 : 1;
        const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
            (index + offset + tabs.length) % tabs.length];
        next.focus();
        next.click();
    };
});

document.querySelector('#reset').onclick = () => {
    if (leafletMaps.has(active)) {
        leafletMaps.get(active).setView([home.lat, home.lng], home.zoom, { reset: true, animate: false });
    }
    if (active === 'mapbox') {
        mapbox.jumpTo({ center: [home.lng, home.lat], zoom: home.zoom - 1, bearing: 0, pitch: 0 });
    }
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

function startDemo() {
    const engine = new URL(location.href).searchParams.get('engine');
    activate(tabs.some(tab => tab.id === engine) ? engine : 'leaflet2', true);
}

const fallback = document.querySelector('script[data-fallback]')?.dataset.fallback;
if (location.protocol === 'file:') {
    errorBox.textContent = 'Open this demo through a web server (HTTP or HTTPS). OpenStreetMap tiles may be blocked for local files.';
    errorBox.hidden = false;
    document.querySelectorAll('button, input').forEach(control => control.disabled = true);
} else if (!window.MapTrackPos && fallback) {
    const script = document.createElement('script');
    script.src = fallback;
    script.onload = startDemo;
    script.onerror = () => {
        errorBox.textContent = 'Could not load map-track-pos. Please reload the page.';
        errorBox.hidden = false;
    };
    document.head.append(script);
} else {
    startDemo();
}
