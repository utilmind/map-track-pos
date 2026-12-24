'use strict';

const tabs = [...document.querySelectorAll('[role=tab]')];
const panels = [...document.querySelectorAll('[role=tabpanel]')];
const stage = document.querySelector('.stage');
const hashField = document.querySelector('#hash');
const errorBox = document.querySelector('#error');
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const home = { lat: 50.4501, lng: 30.5234, zoom: 12 };
let leaflet, mapbox, active;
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
    const map = active === 'leaflet' ? leaflet : mapbox;
    const { lat, lng } = map.getCenter();
    return { lat, lng, zoom: map.getZoom() + (map === mapbox ? 1 : 0) };
}

// The plugin's automatic Leaflet handler captures its mode on initialization.
// Serialize on moveend instead so the format can change at runtime.
function publish() {
    if (!active || publishing) return;
    // Measuring straight bounds in Mapbox can itself trigger moveend.
    publishing = true;
    try {
        const info = active === 'leaflet'
            ? leaflet.getViewportInfo(!isCenterZoom)
            : mapboxgl.getViewportInfo(mapbox, isCenterZoom ? 0 : -1);
        const serialized = info.toString(isCenterZoom);
        if (!serialized) return;
        const url = new URL(location.href);
        url.searchParams.set('engine', active);
        const suffix = url.hash.indexOf('&');
        url.hash = serialized + (suffix < 0 ? '' : url.hash.slice(suffix));
        if (url.href !== location.href) history.replaceState(history.state, '', url);
        hashField.value = location.hash;
    } finally {
        publishing = false;
    }
}

function openLeaflet(initial) {
    if (!leaflet) {
        leaflet = L.map('leaflet-map', { zoomSnap: 0, minZoom: 1, maxZoom: 19 });
        leaflet.attributionControl.setPosition('bottomleft');
        L.tileLayer(tiles, { attribution, maxZoom: 19 }).addTo(leaflet);
        if (initial) {
            // The shared restore helper's last argument selects Leaflet coordinate order.
            const start = mapboxgl.restoreViewport(home, isCenterZoom, false, false, true);
            if (start.bounds) {
                leaflet.fitBounds(start.bounds, { animate: false });
                // Leaflet rounds its pixel origin. Keep both corners inside the map.
                if (!leaflet.getBounds().contains(start.bounds)) {
                    leaflet.fitBounds(start.bounds, { padding: [1, 1], animate: false });
                }
            } else {
                leaflet.setView([start.lat, start.lng], start.zoom);
            }
        }
        leaflet.on('moveend', () => {
            if (active === 'leaflet') publish();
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
            mapbox.fitBounds(start.bounds, { animate: false });
            mapbox.jumpTo({ bearing: start.bearing, pitch: start.pitch });
        }
        mapbox.on('moveend', () => {
            if (active === 'mapbox') publish();
        });
    }
    mapbox.resize();
    if (!initial) mapbox.jumpTo(camera);
}

function activate(engine, initial = false) {
    if (active === engine) return;
    if (active) {
        const previous = active === 'leaflet' ? leaflet : mapbox;
        previous.stop();
        view = readView();
    }
    active = engine;
    stage.dataset.engine = engine;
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

    // Fitting a different aspect ratio reveals extra ground. Keep the original
    // bounds link until the user actually changes the view.
    if (initial && !isCenterZoom && mapboxgl.getViewportInfo(location.hash, engine === 'leaflet')?.bounds) {
        hashField.value = location.hash;
    } else {
        publish();
    }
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

if (location.protocol === 'file:') {
    errorBox.textContent = 'Open this demo through a web server (HTTP or HTTPS). OpenStreetMap tiles may be blocked for local files.';
    errorBox.hidden = false;
    document.querySelectorAll('button, input').forEach(control => control.disabled = true);
} else {
    activate(new URL(location.href).searchParams.get('engine') === 'mapbox' ? 'mapbox' : 'leaflet', true);
}
