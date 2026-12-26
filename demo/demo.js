'use strict'

const {
    tabs, stage, showHash, prefix, key, engine: initialEngine, savedEngine,
    hash, position, centerZoom, select, updateFormat
} = window.demoState
const hashField = document.querySelector('#hash')
const copy = document.querySelector('#copy')
// A shared URL wins even over a save from the last five seconds.
const restoreKey = hash ? false : key
const sourceEngine = hash ? initialEngine : savedEngine
const fromGL = sourceEngine === 'maplibre' || sourceEngine === 'mapbox'
let hashSuffix = ''
const errorBox = document.querySelector('#error')
const tiles = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const home = { lat: 50.4501, lng: 30.5234, zoom: 12 }
const maps = new Map()
const glHelpers = new Map()
let active
let sharedBounds
let fittedView
let view = home
const formats = document.querySelectorAll('input[name="format"]')
let isCenterZoom = centerZoom

showHash.onchange = () => {
    updateFormat(isCenterZoom)
    publish()
}

formats.forEach(input => input.onchange = () => {
    isCenterZoom = input.value === 'center'
    updateFormat(isCenterZoom)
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
function publish() {
    if (!active) {
        return
    }
    const url = new URL(location.href)
    url.searchParams.set('engine', active)
    if (url.hash) {
        hashSuffix = url.hash.match(/&.*/)?.[0] || ''
    }
    let value = isCenterZoom ? undefined : sharedBounds
    if (!value) {
        const map = maps.get(active)
        const gl = glHelpers.get(active)
        const info = gl ? gl.getViewportInfo(map, isCenterZoom ? 0 : -1) : map.getViewportInfo(!isCenterZoom)
        value = info && info.toString(isCenterZoom)
        if (!value) {
            return
        }
    }

    // Use the same viewport for storage and the URL, excluding unrelated hash fields.
    url.hash = showHash.checked ? value + hashSuffix : ''
    hashField.value = showHash.checked ? url.hash : value
    try {
        localStorage.setItem(key, value + '|' + Date.now())
        localStorage.setItem(prefix + 'engine', active)
        localStorage.setItem(prefix + 'showHash', String(showHash.checked))
    } catch {
        if (!showHash.checked) {
            hashField.value = 'Storage unavailable'
        }
    }
    if (url.href !== location.href) {
        history.replaceState(history.state, '', url)
    }
}

function registerMap(engine, map) {
    maps.set(engine, map)
    map.on('moveend', () => {
        if (active !== engine) {
            return
        }
        // A resize or stop can emit moveend without changing the camera.
        if (sharedBounds) {
            const current = readView()
            if (Object.keys(current).every(key => current[key] === fittedView[key])) {
                return
            }
            sharedBounds = undefined
        }
        publish()
    })
}

function openLeaflet(engine, api, initial) {
    let leaflet = maps.get(engine)
    if (!leaflet) {
        const MapClass = api.LeafletMap || api.Map
        // Allow GL zoom zero until the saved zoom has been converted to Leaflet's scale.
        const convertZoom = initial && centerZoom && fromGL
        leaflet = new MapClass(engine + '-map', { zoomSnap: 0, minZoom: convertZoom ? 0 : 1, maxZoom: 19 })
        leaflet.attributionControl.setPosition('bottomleft')
        new api.TileLayer(tiles, { attribution, maxZoom: 19 }).addTo(leaflet)
        if (initial) {
            leaflet.restoreViewport(home, {
                storageKey: restoreKey, noHashline: !hash,
                track: false, animate: false, isCenterZoom,
                padding: isCenterZoom ? [0, 0] : [1, 1]
            })
            if (convertZoom) {
                if (leaflet.isViewportRestored) {
                    leaflet.setZoom(leaflet.getZoom() + 1, { animate: false })
                }
                leaflet.setMinZoom(1)
            }
            if (!centerZoom && leaflet.isViewportRestored) {
                sharedBounds = position.replace(/^#/, '')
            }
        }
        registerMap(engine, leaflet)
    }
    if (!initial) {
        leaflet.invalidateSize({ pan: false })
        // Reset the center directly to avoid rounding a pan to whole pixels.
        leaflet.setView([view.lat, view.lng], view.zoom, { reset: true, animate: false })
    }
}

// Leaflet saves NW/SE and some city links use SW/NE. GL requires SW followed by NE.
function applyGLBounds(map, gl, view) {
    if (view.latSW > view.latNE || view.lngSW > view.lngNE) {
        const bounds = [
            [Math.min(view.lngSW, view.lngNE), Math.min(view.latSW, view.latNE)],
            [Math.max(view.lngSW, view.lngNE), Math.max(view.latSW, view.latNE)]
        ]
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
            ? gl.restoreViewport(camera, isCenterZoom, restoreKey, !hash)
            : camera
        if (start.restored && sourceEngine && !fromGL && !start.bounds) {
            --start.zoom
        }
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
            applyGLBounds(map, gl, start)
            sharedBounds = position.replace(/^#/, '')
        }
        glHelpers.set(engine, gl)
        registerMap(engine, map)
    } else {
        map.resize()
        map.jumpTo(camera)
    }
}

const assets = new Map()
let requested

// Share pending requests across rapid tab switches. A failed asset can be retried.
function loadAsset(url, engine) {
    if (!assets.has(url)) {
        const pending = new Promise((resolve, reject) => {
            const element = document.createElement(engine ? 'link' : 'script')
            if (engine) {
                element.rel = 'stylesheet'
                element.href = url
                element.dataset.engine = engine
            } else {
                element.src = url
            }
            element.onload = resolve
            element.onerror = () => {
                assets.delete(url)
                element.remove()
                reject(new Error('Could not load ' + url))
            }
            document.getElementById('demo-css').before(element)
        })
        assets.set(url, pending)
    }
    return assets.get(url)
}

async function loadLibrary(engine) {
    const { src, global } = document.getElementById(engine).dataset
    // Each distribution pairs its JS entry point with a matching stylesheet.
    const style = loadAsset(src.replace(/\.m?js$/, '.css'), engine)
    const script = global ? loadAsset(src) : import(src)

    // Leaflet 1 and 2 share class names, so only the active stylesheet may apply.
    for (const css of document.querySelectorAll('link[data-engine]')) {
        css.media = css.dataset.engine === engine ? 'all' : 'not all'
    }
    const [api] = await Promise.all([script, style])
    return global ? window[global] : api
}

async function activate(engine) {
    requested = engine
    if (active === engine) {
        return
    }

    if (active) {
        maps.get(active).stop()
        view = readView()
        active = null
    }
    select(engine)
    stage.setAttribute('aria-busy', 'true')
    errorBox.hidden = true
    const isGL = engine === 'maplibre' || engine === 'mapbox'
    try {
        const api = await loadLibrary(engine)
        if (requested !== engine || active === engine) {
            return
        }
        // The first engine that finishes opening owns the initial restore.
        const initial = maps.size === 0
        if (isGL) {
            openGL(engine, api, initial)
        } else {
            if (!maps.has(engine)) {
                MapTrackPos.installLeaflet(api)
            }
            openLeaflet(engine, api, initial)
        }
        active = engine
    } catch (error) {
        if (requested !== engine) {
            return
        }
        stage.setAttribute('aria-busy', 'false')
        console.error(error)
        const name = document.getElementById(engine).textContent
        errorBox.textContent = 'Could not open ' + name + '. Check your connection' +
            (isGL ? ' and WebGL support' : '') + ' or try another tab.'
        errorBox.hidden = false
        return
    }

    stage.setAttribute('aria-busy', 'false')
    if (sharedBounds) {
        fittedView = readView()
    }
    publish()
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
    updateFormat(isCenterZoom)

    const map = maps.get(active)
    const gl = glHelpers.get(active)
    if (gl) {
        applyGLBounds(map, gl, gl.getViewportInfo(link.hash))
    } else {
        const bounds = link.hash.slice(1).split('x').map(pair => pair.split(',').map(Number))
        map.fitBounds(bounds, { animate: false, padding: [1, 1] })
    }

    // Fitting the city can reveal extra ground on a wider screen.
    sharedBounds = link.hash.slice(1)
    fittedView = readView()
    publish()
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
    activate(initialEngine)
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
