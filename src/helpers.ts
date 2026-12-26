import type {
    BoundsConstructor,
    Corners,
    GLBounds,
    GLMap,
    LatLng,
    ParsedView,
    Point,
    StorageKey,
    TrackingState,
    ViewInfo,
    ViewportMap
} from './types.js'

// Defaults
// ========

const defStorageKey = 'map-pos'
const defIsCenterZoom = true
const hashDelimiter = '&'
// A quick reload can leave the URL one move behind the stored view.
const storagePriorityMs = 5000


// Shared helpers
// ==============

// Leaflet rotation plugins can also provide getPitch() and getBearing().
export function isGLMap(map: ViewportMap): map is GLMap {
    return 'jumpTo' in map && typeof map.jumpTo === 'function'
}

// Hidden map tabs must not overwrite the visible map's position.
export function isVisible(el: { offsetWidth: number } | null) {
    return !!el && el.offsetWidth > 0
}

function updateHash(hash: string | undefined, noHashline?: boolean) {
    if (hash && !noHashline) {
        // FormSaver and other tools can use the rest of the hash.
        const { hash: current, href } = window.location
        const suffix = current.indexOf(hashDelimiter)
        if (suffix !== -1) {
            hash += current.slice(suffix)
        }

        // Preserve the query and router state without adding a history entry.
        if ('#' + hash !== current) {
            window.history.replaceState(window.history.state, '', href.split('#', 1)[0] + '#' + hash)
        }
    }
}


// Coordinate display
// ==================

export function latLngToStr(latLng: LatLng | Point, numClass?: string) {
    const array = Array.isArray(latLng)
    const lat = array ? latLng[0] : latLng.lat
    const lng = array ? latLng[1] : latLng.lng

    const start = numClass ? '<span class="' + numClass + '">' : ''
    const end = numClass ? '</span>' : ''

    return start + Math.abs(+lat.toFixed(3)) + end + '°' + (lat > 0 ? 'N' : 'S') + ' / '
        + start + Math.abs(+lng.toFixed(3)) + end + '°' + (lng > 0 ? 'E' : 'W')
}


// GL bounds
// =========

// Measure a north-up, untilted GL viewport without moving the live camera.
export function getStraightBounds(map: GLMap, Bounds?: BoundsConstructor, current = map.getBounds()) {
    if (!current || (!map.getBearing() && !map.getPitch())) {
        return current
    }

    const { clientWidth: width, clientHeight: height } = map.getCanvas?.() ?? {}
    const projection = map.getProjection?.()
    const kind = projection?.name ?? projection?.type
    if (!width || !height || (kind && kind !== 'mercator')) {
        return current
    }

    // GL uses a 512 CSS pixel world at zoom zero. Padding shifts the center
    // within the full canvas, independently of the device pixel ratio.
    const { lat, lng } = map.getCenter()
    const { left = 0, right = 0, top = 0, bottom = 0 } = map.getPadding?.() ?? {}
    const x = (width + left - right) / 2
    const y = (height + top - bottom) / 2
    const scale = 360 / (512 * 2 ** map.getZoom())
    const radians = Math.PI / 180
    const northing = Math.asinh(Math.tan(lat * radians))

    function latitude(offset: number) {
        return Math.atan(Math.sinh(northing + offset * scale * radians)) / radians
    }

    // Keep longitudes continuous across the antimeridian.
    const corners: Corners = [
        [lng - x * scale, latitude(y - height)],
        [lng + (width - x) * scale, latitude(y)]
    ]
    return Bounds ? new Bounds(corners) : corners
}

function boundsArray(bounds: GLBounds | Corners) {
    if (Array.isArray(bounds)) {
        return bounds
    }
    if (bounds.toArray) {
        return bounds.toArray()
    }

    const sw = bounds.getSouthWest()
    const ne = bounds.getNorthEast()
    return [[sw.lng, sw.lat], [ne.lng, ne.lat]]
}


// Parsing and formatting
// ======================

function parseNumber(value: string) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
        return NaN
    }

    const n = Number(value)
    return isFinite(n) ? n : NaN
}

function parseLongitude(value: string, manual?: boolean) {
    const raw = parseNumber(value)
    if (manual && Math.abs(raw) > 180) {
        return ((raw + 180) % 360 + 360) % 360 - 180
    }

    const lng = raw % 360
    if (lng > 180) {
        return lng - 360
    }
    if (lng < -180) {
        return lng + 360
    }

    return lng === 0 ? 0 : lng
}

// Read the first hash segment. Each coordinate pair is latitude first.
function parseViewport(hash: string, leaflet?: boolean, Bounds?: BoundsConstructor, manual?: boolean): ParsedView | false {
    const segment = hash.split(hashDelimiter, 1)[0]
    const parts = segment.replace(/^#/, '').split(/,|%2c/i)
    const lat = parseNumber(parts[0])
    let view: ParsedView
    let bearing = 0
    let pitch = 0

    if (parts.length < 3 || !isFinite(lat) || Math.abs(lat) > 86) {
        return false
    }

    // The manual GL API accepts older links with pitch before bearing.
    let lastTag = ''
    for (let i = 3; i < parts.length; ++i) {
        const token = parts[i].trim()
        const tag = token.slice(-1).toLowerCase()
        const value = parseNumber(token.slice(0, -1).trim())
        if (!isFinite(value)) {
            return false
        }
        if (!manual && (lastTag === 'p' || lastTag === tag)) {
            return false
        }

        if (tag === 'b') {
            bearing = value
        } else if (tag === 'p') {
            pitch = value
        } else {
            return false
        }
        lastTag = tag
    }

    const pair = parts[1].split('x')
    const lng = parseLongitude(pair[0], manual)
    if (!isFinite(lng)) {
        return false
    }

    if (pair.length === 1) {
        if (!/z$/i.test(parts[2])) {
            return false
        }
        const zoom = parseNumber(parts[2].slice(0, -1))
        if (!isFinite(zoom)) {
            return false
        }
        view = { center: leaflet ? [lat, lng] : [lng, lat], zoom, lat, lng, toString: formatViewport }
    } else {
        if (pair.length !== 2) {
            return false
        }
        const south = parseNumber(pair[1])
        const oppositeLng = parseLongitude(parts[2], manual)
        if (!isFinite(south) || Math.abs(south) > 86 || !isFinite(oppositeLng)) {
            return false
        }
        // Leaflet uses NW/SE in the hash. GL maps use NE/SW and expect [lng, lat].
        if (leaflet) {
            view = {
                bounds: [[lat, lng], [south, oppositeLng]],
                latNW: lat, lngNW: lng, latSE: south, lngSE: oppositeLng,
                toString: formatViewport
            }
        } else {
            const bounds: Corners = [[oppositeLng, south], [lng, lat]]
            view = { bounds: Bounds ? new Bounds(bounds) : bounds, toString: formatViewport }
        }
    }

    if (!leaflet || lastTag) {
        view.bearing = bearing
        view.pitch = pitch
    }
    return view
}

function formatBounds(lat: number, lng?: number, oppositeLat?: number, oppositeLng?: number) {
    if (lng !== undefined && oppositeLat !== undefined && oppositeLng !== undefined) {
        return lat + ',' + lng + 'x' + oppositeLat + ',' + oppositeLng
    }
}

// Return the viewport segment without the leading # or any form fields.
function formatViewport(this: ViewInfo, isCenterZoom?: boolean) {
    let value: string | undefined
    if ((isCenterZoom || !this.bounds) && this.lat !== undefined
            && this.lng !== undefined && this.zoom !== undefined) {
        value = this.lat + ',' + this.lng + ',' + this.zoom + 'z'
    } else if (this.latNW !== undefined) {
        value = formatBounds(this.latNW, this.lngNW, this.latSE, this.lngSE)
    } else if (this.slatNE !== undefined) {
        value = formatBounds(this.slatNE, this.slngNE, this.slatSW, this.slngSW)
    } else if (this.latNE !== undefined) {
        value = formatBounds(this.latNE, this.lngNE, this.latSW, this.lngSW)
    }
    if (!value) {
        return
    }
    if (this.bearing) {
        value += ',' + this.bearing + 'b'
    }
    if (this.pitch) {
        value += ',' + this.pitch + 'p'
    }
    return value
}


// Reading and saving views
// ========================

// For a map, pass true for bounds or -1 for unrotated GL bounds.
// For a hash string, the second argument selects Leaflet coordinate order.
export function getViewportInfo(
    map: (ViewportMap & TrackingState) | string,
    needBounds?: boolean | number,
    Bounds?: BoundsConstructor,
    manual?: boolean
): ViewInfo | false {
    let view: ViewInfo
    let glMap: GLMap | undefined
    let bounds: GLBounds | Corners | null | undefined

    const isRecover = 'string' === typeof map

    if (isRecover) {
        const isLeaflet = !!needBounds
        const parsed = parseViewport(map, isLeaflet, Bounds, manual)
        if (!parsed) {
            return false
        }
        view = parsed
        if (!isLeaflet) {
            bounds = parsed.bounds
        }
    } else {
        const center = map.getCenter()
        const zoom = map.getZoom()
        const lastView = map._lastViewport

        view = {
            zoom,
            center,
            lat: center.lat,
            lng: center.lng,
            toString: formatViewport,

            // Resizing a GL container can fire moveend without moving the camera.
            isMoved: lastView && (center.lat !== lastView.lat || center.lng !== lastView.lng || zoom !== lastView.zoom),
        }

        if (isGLMap(map)) {
            glMap = map
            if (needBounds) {
                bounds = view.bounds = map.getBounds()
                if (!bounds) {
                    return false
                }
            }
            view.bearing = map.getBearing()
            view.pitch = map.getPitch()
        } else {
            const flat = map._mtpRead?.(view, needBounds === -1)
            if (!needBounds) {
                return view
            }
            const corners = flat || map.getBounds()
            const nw = corners.getNorthWest()
            const se = corners.getSouthEast()

            view.bounds = corners
            view.latNW = nw.lat
            view.lngNW = nw.lng
            view.latSE = se.lat
            view.lngSE = se.lng
        }
    }

    if (bounds) {
        // GL maps return [southwest, northeast], each in longitude-first order.
        let boundsArr = boundsArray(bounds)
        view.latSW = boundsArr[0][1]
        view.lngSW = boundsArr[0][0]
        view.latNE = boundsArr[1][1]
        view.lngNE = boundsArr[1][0]

        if (isRecover || (typeof needBounds === 'number' && needBounds < 0)) {
            if (glMap && (view.bearing || view.pitch)) {
                bounds = getStraightBounds(glMap, Bounds, bounds)
                if (!bounds) {
                    return false
                }
                boundsArr = boundsArray(bounds)
            }

            view.straightBounds = bounds
            view.slatSW = boundsArr[0][1]
            view.slngSW = boundsArr[0][0]
            view.slatNE = boundsArr[1][1]
            view.slngNE = boundsArr[1][0]
        }
    }

    return view
}

export function selectStorageKey(storageKey?: StorageKey) {
    return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey
}

// Call once per moveend. Skip hidden maps.
export function trackViewport(
    map: ViewportMap & TrackingState,
    isCenterZoom: boolean = defIsCenterZoom,
    storageKey?: StorageKey,
    noHashline?: boolean,
    state: TrackingState = map
) {
    if (!isVisible(map.getContainer())) {
        return
    }

    const view = getViewportInfo(map, isCenterZoom ? 0 : -1)
    if (!view) {
        return
    }

    const hash = view.toString(isCenterZoom)
    if (!hash) {
        return
    }

    if (hash !== state._lastVStr) {
        updateHash(hash, noHashline)
        if (storageKey === undefined || storageKey) {
            try {
                // The timestamp lets a recent save take precedence during a reload.
                window.localStorage.setItem(selectStorageKey(storageKey), hash + '|' + Date.now())
            } catch {
                // Storage may be blocked or full. URL tracking still works.
            }
        }

        state._lastViewport = view
        state._lastVStr = hash
    }

    return view
}

// Each binding owns its listeners, including any pending rotation updates.
export function watchViewport(map: ViewportMap, save: () => void) {
    const gl = isGLMap(map)
    const endEvent = gl ? 'remove' : 'unload'
    const stop = gl ? undefined : map._mtpWatch?.(save)

    function dispose() {
        stop?.()
        if (!gl && map._mtpStop === dispose) {
            map._mtpStop = undefined
        }
        map.off('moveend', save)
        map.off(endEvent, dispose)
        window.removeEventListener('beforeunload', save)
    }

    map.on('moveend', save)
    map.on(endEvent, dispose)
    window.addEventListener('beforeunload', save)
    return dispose
}

function readStoredViewport(key?: StorageKey) {
    if (key !== undefined && !key) {
        return null
    }

    try {
        const value = window.localStorage.getItem(selectStorageKey(key))
        if (!value) {
            return null
        }
        const [hash, timestamp] = value.split('|')
        return { hash, recent: parseInt(timestamp, 10) + storagePriorityMs >= Date.now() }
    } catch {
        return null
    }
}

// The classic API uses the default when the preferred source is malformed.
// The manual GL API tries the other source first.
export function restoreSavedViewport<T>(
    defViewport: T,
    isCenterZoom?: boolean,
    storageKey?: StorageKey,
    noHashline?: boolean,
    isLeaflet?: boolean,
    Bounds?: BoundsConstructor,
    manual = false
): ViewInfo | T {
    const stored = readStoredViewport(storageKey)
    const hash = noHashline ? '' : window.location.hash
    const sources = stored?.recent || !hash ? ['storage', 'hash'] : ['hash', 'storage']
    for (const source of sources) {
        const value = source === 'hash' ? hash : stored?.hash
        const view = value && getViewportInfo(value, isLeaflet, Bounds, manual)
        if (view) {
            view.restored = source
            if (source === 'storage') {
                updateHash(view.toString(isCenterZoom ?? defIsCenterZoom), noHashline)
            }
            return view
        }
        if (!manual) {
            break
        }
    }
    return defViewport
}
