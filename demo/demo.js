'use strict'

const tabs = [...document.querySelectorAll('[role=tab]')]
const panels = [...document.querySelectorAll('[role=tabpanel]')]
const stage = document.querySelector('.stage')
const hashField = document.querySelector('#hash')
const hashLabel = document.querySelector('label[for=hash]')
const showHash = document.querySelector('#show-hash')
const copy = document.querySelector('#copy')
const storageMode = 'map-track-pos.demo.engine'
let hashSuffix = ''
const errorBox = document.querySelector('#error')
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const home = { lat: 50.4501, lng: 30.5234, zoom: 12 }
const maps = new Map()
const glHelpers = new Map()
let active
let restoredBounds = false
let view = home
const formats = document.querySelectorAll('input[name="format"]')
let isCenterZoom = true

function storageKey(engine) {
    return showHash.checked ? false : 'map-track-pos.demo.' + engine
}

function savedPosition(engine) {
    try {
        return localStorage.getItem(storageKey(engine))?.split('|')[0] || ''
    } catch {
        return ''
    }
}

function rememberMode() {
    hashLabel.textContent = showHash.checked ? 'URL hash' : 'localStorage · ' + storageKey(active)
    try {
        if (showHash.checked) {
            localStorage.removeItem(storageMode)
        } else {
            localStorage.setItem(storageMode, active)
        }
    } catch {
        // The map remains usable when storage is blocked.
    }
}

function updateFormat() {
    stage.classList.toggle('bounds', !isCenterZoom)
    formats[0].checked = isCenterZoom
    formats[1].checked = !isCenterZoom
    copy.hidden = !showHash.checked
    document.querySelector('#hint').textContent = !showHash.checked
        ? 'Move the map, then reload to restore your view in this browser.'
        : isCenterZoom
            ? 'Reopen the link to restore the same center and zoom.'
            : 'Open the link on a different screen to fit the saved area.'
}

showHash.onchange = () => {
    rememberMode()
    updateFormat()
    publish()
}

formats.forEach(input => input.onchange = () => {
    isCenterZoom = input.value === 'center'
    updateFormat()
    publish()
})

// Use Leaflet's 256 px world at zoom zero as the common scale.
// Both GL engines start at 512 px, so their equivalent zoom is one less.
function readView() {
    const map = maps.get(active)
    const { lat, lng } = map.getCenter()
    const zoom = map.getZoom()
    if (glHelpers.has(active)) {
        return { lat, lng, zoom: zoom + 1, bearing: map.getBearing(), pitch: map.getPitch() }
    }
    return { lat, lng, zoom }
}

// Serialize on moveend so the format can change while a map is open.
function publish(sharedBounds) {
    if (!active) {
        return
    }
    const url = new URL(location.href)
    url.searchParams.set('engine', active)
    if (url.hash) {
        hashSuffix = url.hash.match(/&.*/)?.[0] || ''
    }
    const map = maps.get(active)
    if (showHash.checked) {
        const gl = glHelpers.get(active)
        const info = gl ? gl.getViewportInfo(map, isCenterZoom ? 0 : -1) : map.getViewportInfo(!isCenterZoom)
        const serialized = info && info.toString(isCenterZoom)
        if (!serialized) {
            return
        }
        url.hash = (sharedBounds || serialized) + hashSuffix
        hashField.value = url.hash
    } else {
        url.hash = ''
        MapTrackPos.trackMapViewport(map, {
            mode: isCenterZoom ? 'center-zoom' : 'bounds',
            syncHash: false,
            storageKey: storageKey(active)
        })
        hashField.value = savedPosition(active) || 'Storage unavailable'
    }
    if (url.href !== location.href) {
        history.replaceState(history.state, '', url)
    }
}

function registerMap(engine, map) {
    maps.set(engine, map)
    map.on('moveend', () => {
        if (active === engine) {
            publish()
        }
    })
}

function openLeaflet(engine, api, initial) {
    let leaflet = maps.get(engine)
    if (!leaflet) {
        const MapClass = api.LeafletMap || api.Map
        leaflet = new MapClass(engine + '-map', { zoomSnap: 0, minZoom: 1, maxZoom: 19 })
        leaflet.attributionControl.setPosition('bottomleft')
        new api.TileLayer(tiles, { attribution, maxZoom: 19 }).addTo(leaflet)
        if (initial) {
            leaflet.restoreViewport(home, {
                storageKey: storageKey(engine), noHashline: !showHash.checked,
                track: false, animate: false, isCenterZoom,
                padding: isCenterZoom ? [0, 0] : [1, 1]
            })
            restoredBounds = !isCenterZoom && leaflet.isViewportRestored
        }
        registerMap(engine, leaflet)
    }
    if (!initial) {
        leaflet.invalidateSize({ pan: false })
        // Reset the center directly to avoid rounding a pan to whole pixels.
        leaflet.setView([view.lat, view.lng], view.zoom, { reset: true, animate: false })
    }
}

// Older city links (including Kyiv) sometimes list SW before NE. MapLibre
// needs SW first in the bounds array, even when the original hash is reversed.
function applyGLBounds(map, gl, view) {
    if (view.latSW > view.latNE) {
        const [ne, sw] = view.bounds.toArray()
        const bounds = [sw, ne]
        gl.applyViewport(map, { ...view, bounds, straightBounds: bounds })
    } else {
        gl.applyViewport(map, view)
    }
}

function openGL(engine, api, initial) {
    const camera = {
        center: [view.lng, view.lat], zoom: view.zoom - 1,
        bearing: view.bearing ?? 0, pitch: view.pitch ?? 0
    }
    let map = maps.get(engine)
    if (!map) {
        const gl = MapTrackPos.createGLHelpers(api)
        const start = initial
            ? gl.restoreViewport(camera, isCenterZoom, storageKey(engine), !showHash.checked)
            : camera
        map = new api.Map({
            container: engine + '-map',
            style: {
                version: 8,
                sources: { osm: { type: 'raster', tiles: [tiles], tileSize: 256, maxzoom: 19, attribution } },
                layers: [{ id: 'osm', type: 'raster', source: 'osm' }]
            },
            minZoom: 0,
            maxZoom: 18,
            ...(start.bounds ? camera : start)
        })
        map.addControl(new api.NavigationControl(), 'top-left')
        if (start.bounds) {
            restoredBounds = true
            applyGLBounds(map, gl, start)
        }
        glHelpers.set(engine, gl)
        registerMap(engine, map)
    } else {
        map.resize()
        map.jumpTo(camera)
    }
}

let leaflet2
let requested
async function loadLibrary(engine) {
    if (engine === 'maplibre') {
        // Resolve the module next to its pinned stylesheet so both versions match.
        const css = document.querySelector('#css-maplibre')
        return import(new URL('maplibre-gl.mjs', css.href).href)
    }
    if (engine === 'leaflet2') {
        if (!leaflet2) {
            const api = await import('https://cdn.jsdelivr.net/npm/leaflet@2.0.0-beta.6/dist/leaflet.js')
            MapTrackPos.installLeaflet(api)
            leaflet2 = api
        }
        return leaflet2
    }
    return engine === 'mapbox' ? mapboxgl : L
}

async function activate(engine, initial = false) {
    requested = engine
    if (active === engine) {
        return
    }

    const isGL = engine === 'maplibre' || engine === 'mapbox'
    let api, loadError
    try {
        api = await loadLibrary(engine)
    } catch (error) {
        loadError = error
    }
    if (requested !== engine || active === engine) {
        return
    }
    if (active) {
        maps.get(active).stop()
        view = readView()
    }
    // Resizing and positioning the next map can emit intermediate moveend events.
    active = null
    document.querySelector('#css-leaflet2').disabled = engine !== 'leaflet2'
    document.querySelector('#css-leaflet').disabled = engine !== 'leaflet'
    stage.dataset.engine = engine
    tabs.forEach((tab, index) => {
        const selected = tab.id === engine
        panels[index].hidden = !selected
        tab.setAttribute('aria-selected', String(selected))
        tab.tabIndex = selected ? 0 : -1
    })
    errorBox.hidden = true
    try {
        if (loadError) {
            throw loadError
        }
        if (isGL) {
            openGL(engine, api, initial)
        } else {
            openLeaflet(engine, api, initial)
        }
        active = engine
    } catch (error) {
        console.error(error)
        const name = document.getElementById(engine).textContent
        errorBox.textContent = 'Could not open ' + name + '. Check your connection' +
            (isGL ? ' and WebGL support' : '') + ' or try another tab.'
        errorBox.hidden = false
        return
    }

    // Fitting a different aspect ratio reveals extra ground. Keep the original
    // bounds link until the user actually changes the view.
    if (!showHash.checked) {
        rememberMode()
    }
    if (initial && restoredBounds) {
        hashField.value = showHash.checked ? location.hash : savedPosition(active)
    } else {
        publish()
    }
}

tabs.forEach((tab, index) => {
    tab.onclick = () => activate(tab.id)
    tab.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return
        }
        event.preventDefault()
        const offset = event.key === 'ArrowLeft' ? -1 : 1
        const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
            (index + offset + tabs.length) % tabs.length]
        next.focus()
        next.click()
    }
})

document.querySelector('.cities').onclick = event => {
    const link = event.target.closest('a')
    if (!active || !link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        return
    }
    event.preventDefault()
    isCenterZoom = false
    updateFormat()

    const map = maps.get(active)
    const gl = glHelpers.get(active)
    if (gl) {
        applyGLBounds(map, gl, gl.getViewportInfo(link.hash))
    } else {
        const bounds = link.hash.slice(1).split('x').map(pair => pair.split(',').map(Number))
        map.fitBounds(bounds, { animate: false, padding: [1, 1] })
    }

    // Keep the original bounds even if the screen shows a wider area.
    publish(link.hash)
    stage.scrollIntoView({ block: 'nearest' })
}

document.querySelector('#reset').onclick = () => {
    const map = maps.get(active)
    if (glHelpers.has(active)) {
        map.jumpTo({ center: [home.lng, home.lat], zoom: home.zoom - 1, bearing: 0, pitch: 0 })
    } else {
        map?.setView([home.lat, home.lng], home.zoom, { reset: true, animate: false })
    }
}

let timer
copy.onclick = async () => {
    clearTimeout(timer)
    try {
        await navigator.clipboard.writeText(location.href)
        copy.textContent = 'Copied!'
    } catch {
        window.prompt('Copy this link', location.href)
    }
    timer = setTimeout(() => {
        copy.textContent = 'Copy link'
    }, 1600)
}

function startDemo() {
    let engine = new URL(location.href).searchParams.get('engine')
    // A shared URL always wins over this browser's storage preference.
    if (!location.hash) {
        try {
            const savedEngine = localStorage.getItem(storageMode)
            showHash.checked = !savedEngine
            engine = engine || savedEngine
        } catch {
            showHash.checked = true
        }
    } else {
        showHash.checked = true
    }
    const position = showHash.checked ? location.hash.split('&', 1)[0] : savedPosition(engine)
    isCenterZoom = !position.includes('x')
    updateFormat()
    activate(tabs.some(tab => tab.id === engine) ? engine : 'leaflet2', true)
}

const fallback = document.querySelector('script[data-fallback]')?.dataset.fallback
if (location.protocol === 'file:') {
    errorBox.textContent = 'Open this demo through a web server (HTTP or HTTPS). OpenStreetMap tiles may be blocked for local files.'
    errorBox.hidden = false
    document.querySelectorAll('button, input').forEach(control => control.disabled = true)
} else if (!window.MapTrackPos?.createGLHelpers && fallback) {
    const script = document.createElement('script')
    script.src = fallback
    script.onload = startDemo
    script.onerror = () => {
        errorBox.textContent = 'Could not load map-track-pos. Please reload the page.'
        errorBox.hidden = false
    }
    document.head.append(script)
} else {
    startDemo()
}
