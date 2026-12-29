'use strict'

const {
    tabs, stage, settingsForm, settings, key, engine: initialEngine, savedEngine,
    hash, hashSuffix, showHash, includeFilters, position, centerZoom, select, updateFormat
} = window.demoState
const hashField = document.querySelector('#hash')
const copy = document.querySelector('#copy')
// A shared URL wins even over a save from the last five seconds.
const restoreKey = hash ? false : key
const sourceEngine = hash ? initialEngine : savedEngine
const fromGL = sourceEngine === 'maplibre' || sourceEngine === 'mapbox'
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
const { rotate, format } = settingsForm.elements
let isCenterZoom = centerZoom

const rotation = rotate.closest('.rotation')
rotation.onpointerenter = () => rotation.classList.remove('dismissed')
rotation.addEventListener('focusin', () => rotation.classList.remove('dismissed'))
rotation.onkeydown = event => {
    if (event.key === 'Escape') {
        rotation.classList.add('dismissed')
    }
}
rotation.querySelector('button').onclick = () => rotation.classList.remove('dismissed')
includeFilters.onchange = publish
settingsForm.onchange = event => {
    if (event.target === rotate) {
        rotation.classList.add('dismissed')
        activate(stage.dataset.engine, true)
        return
    }
    isCenterZoom = format.value === 'center'
    updateFormat(isCenterZoom)
    publish()
}

// Use Leaflet's 256 px world at zoom zero as the common scale.
// Both GL engines start at 512 px, so their equivalent zoom is one less.
function readView() {
    const map = maps.get(active)
    if (!glHelpers.has(active)) {
        // Flat Leaflet changes only position and scale. Carry the last angles
        // across tabs in memory, while respecting explicit zeroes from the adapter.
        const { lat, lng, zoom, bearing = view.bearing, pitch = view.pitch } = map.getViewportInfo()
        return { lat, lng, zoom, bearing, pitch }
    }
    const { lat, lng } = map.getCenter()
    return { lat, lng, zoom: map.getZoom() + 1, bearing: map.getBearing(), pitch: map.getPitch() }
}

function flatBounds(value) {
    return value?.split(',').slice(0, 3).join(',')
}

// Use the same serializer for camera changes and toolbar actions.
function publish() {
    if (!active) {
        return
    }
    const url = new URL(location.href)
    const share = showHash.checked && includeFilters.checked && settings
    // Keep old query links working, but avoid two sources for the same setting.
    if (share) {
        url.searchParams.delete('engine')
    } else {
        url.searchParams.set('engine', active)
    }
    if (!share && rotate.checked) {
        url.searchParams.set('rotate', '1')
    } else {
        url.searchParams.delete('rotate')
    }
    let value = isCenterZoom ? undefined : sharedBounds
    if (value && active.startsWith('leaflet') && !rotate.checked) {
        // Keep the original GL link intact for the return trip.
        value = flatBounds(value)
    }
    if (!value) {
        const map = maps.get(active)
        const gl = glHelpers.get(active)
        const bounds = isCenterZoom ? 0 : -1
        const info = gl ? gl.getViewportInfo(map, bounds) : map.getViewportInfo(bounds)
        value = info && info.toString(isCenterZoom)
        if (!value) {
            return
        }
    }

    // Use the same viewport for storage and the URL, excluding unrelated hash fields.
    url.hash = showHash.checked ? value : ''
    if (share) {
        url.href = window.FormSaver.createFormUrl(url, settings.getValues(), { keepPrefix: true })
    }
    if (showHash.checked) {
        url.hash += hashSuffix
    }
    hashField.value = showHash.checked ? url.hash : value
    try {
        localStorage.setItem(key, value + '|' + Date.now())
    } catch {
        if (!showHash.checked) {
            hashField.value = 'Storage unavailable'
        }
    }
    if (url.href !== location.href) {
        history.replaceState(history.state, '', url)
    }
}

function cameraChanged(current) {
    return Object.keys(current).some(key => current[key] !== fittedView[key])
}

function registerMap(engine, map) {
    maps.set(engine, map)

    function save() {
        if (active !== engine || maps.get(engine) !== map) {
            return
        }
        // A resize or stop can emit moveend without changing the camera.
        if (sharedBounds) {
            if (!cameraChanged(readView())) {
                return
            }
            sharedBounds = undefined
        }
        publish()
    }

    map.on('moveend', save)
    if (engine.startsWith('leaflet') && map.options.rotate) {
        // A compass gesture can change both angles without a moveend.
        let timer
        map.on('rotate pitch', () => {
            clearTimeout(timer)
            timer = setTimeout(save, 100)
        })
        map.once('unload', () => clearTimeout(timer))
    }
}

function orient(map, camera) {
    if (map.options.rotate) {
        const { bearing = 0, pitch = 0 } = camera
        if (map.getViewportInfo().bearing !== bearing) {
            map.setBearing(-bearing)
        }
        if (map.getPitch() !== pitch) {
            map.setPitch(pitch)
        }
    }
}

function openLeaflet(engine, api, initial) {
    let leaflet = maps.get(engine)
    if (!leaflet) {
        const MapClass = api.LeafletMap || api.Map
        // Allow GL zoom zero until the saved zoom has been converted to Leaflet's scale.
        const convertZoom = initial && centerZoom && fromGL
        const enabled = rotate.checked
        leaflet = new MapClass(engine + '-map', {
            zoomSnap: 0, minZoom: convertZoom ? 0 : 1, maxZoom: 19,
            rotate: enabled, rotateControl: enabled && { closeOnZeroBearing: false },
            touchRotate: enabled, touchPitch: enabled,
            shiftKeyRotate: enabled, pitchDrag: enabled
        })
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
        orient(leaflet, view)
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
let initialized = false
let leafletQueue = Promise.resolve()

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

async function loadScript(src, global) {
    if (!global) {
        return import(src)
    }
    await loadAsset(src)
    return window[global]
}

const rotationInstalled = new Set()

async function loadLeaflet(engine, src, global, enabled) {
    const api = await loadScript(src, global)
    if (enabled && !rotationInstalled.has(engine)) {
        // leaflet-rotate reads window.L at evaluation time. Run it once per Leaflet
        // namespace and restore the previous global before loading the next tab.
        const adapter = await import(rotate.dataset.adapter)
        const previous = window.L
        try {
            window.L = api
            await loadAsset(rotate.dataset.plugin + '#' + engine)
            adapter.installLeafletRotate(api)
            rotationInstalled.add(engine)
        } finally {
            if (previous) {
                window.L = previous
            } else {
                delete window.L
            }
        }
    }
    return api
}

async function loadLibrary(engine) {
    const { src, global } = document.getElementById(engine).dataset
    // Each distribution pairs its JS entry point with a matching stylesheet.
    const style = loadAsset(src.replace(/\.m?js$/, '.css'), engine)
    let script
    if (engine.startsWith('leaflet')) {
        const enabled = rotate.checked
        script = leafletQueue.then(() => loadLeaflet(engine, src, global, enabled))
        leafletQueue = script.catch(() => undefined)
    } else {
        script = loadScript(src, global)
    }

    // Leaflet 1 and 2 share class names, so only the active stylesheet may apply.
    for (const css of document.querySelectorAll('link[data-engine]')) {
        css.media = css.dataset.engine === engine ? 'all' : 'not all'
    }
    const [api] = await Promise.all([script, style])
    return api
}

async function activate(engine, rebuild = false) {
    if (active === engine && !rebuild) {
        return
    }
    const request = {}
    requested = request

    if (active) {
        const previous = active
        const current = maps.get(active)
        current.stop()
        view = readView()
        if (sharedBounds && cameraChanged(view)) {
            sharedBounds = undefined
        }
        // A hidden, pitched Leaflet map can stall when its container regains its size.
        // Keep the library cached, but recreate the map from the shared camera.
        active = null
        if (!glHelpers.has(previous) && current.options.rotate) {
            // leaflet-rotate attaches drag listeners outside Leaflet's handler registry.
            // Detach them before the next map reuses this container.
            current.shiftKeyRotate.disable()
            current.remove()
            maps.delete(previous)
        }
    }
    select(engine)
    stage.setAttribute('aria-busy', 'true')
    errorBox.hidden = true
    const isGL = engine === 'maplibre' || engine === 'mapbox'
    try {
        const existing = maps.get(engine)
        if (!isGL && existing && existing.options.rotate !== rotate.checked) {
            existing.remove()
            maps.delete(engine)
        }
        const api = await loadLibrary(engine)
        if (requested !== request) {
            return
        }
        // The first engine that finishes opening owns the initial restore.
        const initial = !initialized
        if (isGL) {
            openGL(engine, api, initial)
        } else {
            if (!maps.has(engine)) {
                MapTrackPos.installLeaflet(api)
            }
            openLeaflet(engine, api, initial)
            if (!rotate.checked && (initial || rebuild)) {
                // Starting flat or explicitly disabling rotation discards the angles.
                view = home
                sharedBounds = flatBounds(sharedBounds)
            }
        }
        active = engine
        initialized = true
        settingsForm.elements.engine.value = engine
        settings?.saveForm()
    } catch (error) {
        if (requested !== request) {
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
    view = home
    isCenterZoom = false
    updateFormat(isCenterZoom)
    settings?.saveForm()

    const map = maps.get(active)
    const gl = glHelpers.get(active)
    if (gl) {
        applyGLBounds(map, gl, gl.getViewportInfo(link.hash))
    } else {
        const bounds = link.hash.slice(1).split('x').map(pair => pair.split(',').map(Number))
        orient(map, home)
        map.fitBounds(bounds, { animate: false, padding: [1, 1] })
    }

    // Fitting the city can reveal extra ground on a wider screen.
    sharedBounds = link.hash.slice(1)
    fittedView = readView()
    publish()
    stage.scrollIntoView({ block: 'nearest' })
}

document.querySelector('#reset').onclick = () => {
    view = home
    sharedBounds = undefined
    const map = maps.get(active)
    if (glHelpers.has(active)) {
        map.jumpTo({ center: [home.lng, home.lat], zoom: home.zoom - 1, bearing: 0, pitch: 0 })
    } else if (map) {
        orient(map, home)
        map.setView([home.lat, home.lng], home.zoom, { reset: true, animate: false })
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
