/*!
 * map-track-pos 1.1.0 | https://github.com/utilmind/map-track-pos
 * Copyright (c) 2019-2026 Oleksii Kuznietsov | MIT License
 */
const defStorageKey = 'map-pos';
const defIsCenterZoom = true;
const hashDelimiter = '&';
// A quick reload can leave the URL one move behind the stored view.
const storagePriorityMs = 5000;
// Hidden map tabs must not overwrite the visible map's position.
function isVisible(el) {
    return !!el && el.offsetWidth > 0;
}
function updateHash(hash, noHashline) {
    if (hash && !noHashline) {
        if (hashDelimiter) {
            // FormSaver and other tools can use the rest of the hash.
            const existingHash = window.location.hash;
            const i = existingHash.indexOf(hashDelimiter);
            if (i !== -1) {
                hash += existingHash.slice(i);
            }
        }
        // Keep router state and avoid adding a history entry for every move.
        if ('#' + hash === window.location.hash) {
            return;
        }
        const { origin = '', pathname, search } = window.location;
        window.history.replaceState(window.history.state, '', origin + pathname + search + '#' + hash);
    }
}
const measuring = new WeakSet();
// Camera changes can synchronously emit moveend. Ignore those nested saves.
function getStraightBounds(map) {
    const bearing = map.getBearing();
    const pitch = map.getPitch();
    if (!bearing && !pitch) {
        return map.getBounds();
    }
    measuring.add(map);
    try {
        map.setBearing(0);
        map.setPitch(0);
        return map.getBounds();
    }
    finally {
        try {
            map.setBearing(bearing);
            map.setPitch(pitch);
        }
        finally {
            measuring.delete(map);
        }
    }
}
function boundsArray(bounds) {
    if (Array.isArray(bounds)) {
        return bounds;
    }
    if (bounds.toArray) {
        return bounds.toArray();
    }
    const sw = bounds.getSouthWest();
    const ne = bounds.getNorthEast();
    return [[sw.lng, sw.lat], [ne.lng, ne.lat]];
}
function parseNumber(value) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
        return NaN;
    }
    const n = Number(value);
    return isFinite(n) ? n : NaN;
}
function parseLongitude(value, manual) {
    const raw = parseNumber(value);
    if (manual && Math.abs(raw) > 180) {
        return ((raw + 180) % 360 + 360) % 360 - 180;
    }
    const lng = raw % 360;
    if (lng > 180) {
        return lng - 360;
    }
    if (lng < -180) {
        return lng + 360;
    }
    return lng === 0 ? 0 : lng;
}
// Read the first hash segment. Each coordinate pair is latitude first.
function parseViewport(hash, leaflet, Bounds, manual) {
    if (hashDelimiter) {
        hash = hash.split(hashDelimiter, 1)[0];
    }
    const parts = hash.replace(/^#/, '').replace(/%2C/gi, ',').split(',');
    const lat = parseNumber(parts[0]);
    let view;
    let bearing = 0;
    let pitch = 0;
    if (parts.length < 3 || !isFinite(lat) || Math.abs(lat) > 86) {
        return false;
    }
    // The manual Mapbox API accepts older links with pitch before bearing.
    let lastTag = '';
    for (let i = 3; i < parts.length; i++) {
        const token = parts[i].trim();
        const tag = token.slice(-1).toLowerCase();
        const value = parseNumber(token.slice(0, -1).trim());
        if (!isFinite(value)) {
            return false;
        }
        if (!manual && (lastTag === 'p' || lastTag === tag)) {
            return false;
        }
        if (tag === 'b') {
            bearing = value;
        }
        else if (tag === 'p') {
            pitch = value;
        }
        else {
            return false;
        }
        lastTag = tag;
    }
    const pair = parts[1].split('x');
    const lng = parseLongitude(pair[0], manual);
    if (!isFinite(lng)) {
        return false;
    }
    if (pair.length === 1) {
        if (!/z$/i.test(parts[2])) {
            return false;
        }
        const zoom = parseNumber(parts[2].slice(0, -1));
        if (!isFinite(zoom)) {
            return false;
        }
        view = { center: leaflet ? [lat, lng] : [lng, lat], zoom: zoom, lat: lat, lng: lng };
    }
    else {
        if (pair.length !== 2) {
            return false;
        }
        const south = parseNumber(pair[1]);
        const oppositeLng = parseLongitude(parts[2], manual);
        if (!isFinite(south) || Math.abs(south) > 86 || !isFinite(oppositeLng)) {
            return false;
        }
        // Leaflet uses NW/SE in the hash. Mapbox uses NE/SW and expects [lng, lat].
        if (leaflet) {
            view = {
                bounds: [[lat, lng], [south, oppositeLng]],
                latNW: lat, lngNW: lng, latSE: south, lngSE: oppositeLng
            };
        }
        else {
            const bounds = [[oppositeLng, south], [lng, lat]];
            view = { bounds: Bounds ? new Bounds(bounds) : bounds };
        }
    }
    if (!leaflet) {
        view.bearing = bearing;
        view.pitch = pitch;
    }
    return view;
}
// For a map, pass true for bounds or -1 for unrotated Mapbox bounds.
// For a hash string, the second argument selects Leaflet coordinate order.
function getViewportInfo(map, needBounds, Bounds, manual) {
    let view;
    let mapbox;
    let bounds;
    const isRecover = 'string' === typeof map;
    if (isRecover) {
        const isLeaflet = !!needBounds;
        const parsed = parseViewport(map, isLeaflet, Bounds, manual);
        if (!parsed) {
            return false;
        }
        view = parsed;
        if (!isLeaflet) {
            bounds = parsed.bounds;
        }
    }
    else {
        const center = map.getCenter();
        const zoom = map.getZoom();
        const lastView = map._lastViewport;
        view = {
            zoom,
            center,
            lat: center.lat,
            lng: center.lng,
            // Resizing a Mapbox container can fire moveend without moving the camera.
            isMoved: lastView && (center.lat !== lastView.lat || center.lng !== lastView.lng || zoom !== lastView.zoom),
        };
        if (map.getPitch !== undefined) {
            mapbox = map;
            if (needBounds) {
                bounds = view.bounds = map.getBounds();
                if (!bounds) {
                    return false;
                }
            }
            view.bearing = map.getBearing();
            view.pitch = map.getPitch();
        }
        else if (needBounds) {
            const corners = map.getBounds();
            const nw = corners.getNorthWest();
            const se = corners.getSouthEast();
            view.bounds = corners;
            view.latNW = nw.lat;
            view.lngNW = nw.lng;
            view.latSE = se.lat;
            view.lngSE = se.lng;
        }
    }
    if (bounds) {
        // Mapbox returns [southwest, northeast], each in longitude-first order.
        let boundsArr = boundsArray(bounds);
        view.latSW = boundsArr[0][1];
        view.lngSW = boundsArr[0][0];
        view.latNE = boundsArr[1][1];
        view.lngNE = boundsArr[1][0];
        if (isRecover || (typeof needBounds === 'number' && needBounds < 0)) {
            if (mapbox && (view.bearing || view.pitch)) {
                bounds = getStraightBounds(mapbox);
                if (!bounds) {
                    return false;
                }
                boundsArr = boundsArray(bounds);
            }
            view.straightBounds = bounds;
            view.slatSW = boundsArr[0][1];
            view.slngSW = boundsArr[0][0];
            view.slatNE = boundsArr[1][1];
            view.slngNE = boundsArr[1][0];
        }
    }
    // Return the viewport segment without the leading # or any form fields.
    view.toString = function (isCenterZoom) {
        const v = this;
        let value;
        if (v.lat !== undefined && (isCenterZoom || !v.bounds)) {
            value = v.lat + ',' + v.lng + ',' + v.zoom + 'z';
        }
        else if (v.latNW !== undefined) {
            value = v.latNW + ',' + v.lngNW + 'x' + v.latSE + ',' + v.lngSE;
        }
        else if (v.slatNE !== undefined) {
            value = v.slatNE + ',' + v.slngNE + 'x' + v.slatSW + ',' + v.slngSW;
        }
        else if (v.latNE !== undefined) {
            value = v.latNE + ',' + v.lngNE + 'x' + v.latSW + ',' + v.lngSW;
        }
        else {
            return;
        }
        return value + (v.bearing ? ',' + v.bearing + 'b' : '')
            + (v.pitch ? ',' + v.pitch + 'p' : '');
    };
    return view;
}
function selectStorageKey(storageKey) {
    return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey;
}
// Call once per moveend. Skip hidden maps and temporary camera changes.
function trackViewport(map, isCenterZoom = defIsCenterZoom, storageKey, noHashline, state = map) {
    if (measuring.has(map) || !isVisible(map.getContainer())) {
        return;
    }
    const view = getViewportInfo(map, isCenterZoom ? 0 : -1);
    if (!view) {
        return;
    }
    const hash = view.toString(isCenterZoom);
    if (!hash) {
        return;
    }
    if (hash !== state._lastVStr) {
        updateHash(hash, noHashline);
        if (storageKey === undefined || storageKey) {
            try {
                // The timestamp lets a recent save take precedence during a reload.
                window.localStorage.setItem(selectStorageKey(storageKey), hash + '|' + Date.now());
            }
            catch {
                // Storage may be blocked or full. URL tracking still works.
            }
        }
        state._lastViewport = view;
        state._lastVStr = hash;
    }
    return view;
}
function readStoredViewport(key) {
    if (key !== undefined && !key) {
        return null;
    }
    try {
        const value = window.localStorage.getItem(selectStorageKey(key));
        if (!value) {
            return null;
        }
        const [hash, timestamp] = value.split('|');
        return { hash, recent: parseInt(timestamp, 10) + storagePriorityMs >= Date.now() };
    }
    catch {
        return null;
    }
}
// The classic API uses the default when the preferred source is malformed.
// The manual Mapbox API tries the other source first.
function restoreSavedViewport(defViewport, isCenterZoom, storageKey, noHashline, isLeaflet, Bounds, manual = false) {
    const stored = readStoredViewport(storageKey);
    const hash = noHashline ? '' : window.location.hash;
    const sources = stored?.recent || !hash ? ['storage', 'hash'] : ['hash', 'storage'];
    for (const source of sources) {
        const value = source === 'hash' ? hash : stored?.hash;
        const view = value && getViewportInfo(value, isLeaflet, Bounds, manual);
        if (view) {
            view.restored = source;
            if (source === 'storage') {
                updateHash(view.toString(isCenterZoom ?? defIsCenterZoom), noHashline);
            }
            return view;
        }
        if (!manual) {
            break;
        }
    }
    return defViewport;
}
// Read the camera before constructing a Mapbox map. Return only constructor options.
export function restoreMapViewport(defaultView, { mode, storageKey, syncHash = true } = {}) {
    if (typeof window === 'undefined') {
        return { ...defaultView };
    }
    const view = restoreSavedViewport(null, mode !== 'bounds', storageKey, !syncHash, false, undefined, true);
    if (!view) {
        return { ...defaultView };
    }
    // Without a bounds constructor the parser always returns coordinate arrays.
    const { center, zoom, bounds, bearing, pitch } = view;
    return bounds ? { bounds, bearing, pitch } : { center, zoom, bearing, pitch };
}
const manualStates = new WeakMap();
// For applications that already own the moveend listener.
export function trackMapViewport(map, { mode, storageKey, syncHash = true } = {}) {
    if (typeof window === 'undefined') {
        return;
    }
    if (!manualStates.has(map)) {
        manualStates.set(map, {});
    }
    trackViewport(map, mode !== 'bounds', storageKey, !syncHash, manualStates.get(map));
}
function latLngToStr(latLng, numClass) {
    const lat = 'lat' in latLng ? latLng.lat : latLng[0];
    const lng = 'lng' in latLng ? latLng.lng : latLng[1];
    const numClassStart = numClass ? '<span class="' + numClass + '">' : '', numClassEnd = numClass ? '</span>' : '';
    return numClassStart + Math.abs(+lat.toFixed(3)) + numClassEnd + '°' + (lat > 0 ? 'N' : 'S') + ' / '
        + numClassStart + Math.abs(+lng.toFixed(3)) + numClassEnd + '°' + (lng > 0 ? 'E' : 'W');
}
export function installLeaflet(namespace) {
    const L = namespace;
    const MapClass = L.LeafletMap || L.Map;
    MapClass.include({
        // Set after restoration to "hash", "storage" or false for the default view.
        _viewRestored: undefined,
        isViewportRestored: false,
        isVisible: function () {
            return isVisible(this.getContainer());
        },
        getViewportInfo: function (needBounds, bounds) {
            return getViewportInfo(this, needBounds, bounds);
        },
        // Restore a center or bounds and return the map for chaining.
        // Set track to false to manage moveend events in the application.
        restoreViewport: function (defViewport, options) {
            // In map-track-pos 1.0, callers passed the zoom as a separate argument.
            if (typeof options === 'number' || arguments.length > 2) {
                defViewport = { center: defViewport, zoom: options };
                options = arguments[2];
            }
            if (!options) {
                options = { animate: 0 };
            }
            const map = this;
            const { isCenterZoom, noHashline } = options;
            const storageKey = options.storageKey === undefined ? options.storageName : options.storageKey;
            const vi = restoreSavedViewport(undefined, isCenterZoom, storageKey, noHashline, true);
            const isRestored = vi?.restored || false;
            if (options.track !== false && !map._mapTrackPosHandler
                && (!noHashline || storageKey || storageKey === undefined)) {
                const trackViewportChanges = () => {
                    trackViewport(map, isCenterZoom, storageKey, noHashline);
                };
                map._mapTrackPosHandler = trackViewportChanges;
                map.on('moveend', trackViewportChanges);
                // Capture the current view if the page closes during an animation.
                window.addEventListener('beforeunload', trackViewportChanges);
                map.once('unload', function () {
                    map.off('moveend', trackViewportChanges);
                    window.removeEventListener('beforeunload', trackViewportChanges);
                    delete map._mapTrackPosHandler;
                });
            }
            map.isViewportRestored = map._viewRestored = isRestored;
            if (vi) {
                try {
                    if (vi.bounds) {
                        return map.fitBounds(vi.bounds, options);
                    }
                    if (vi.center) {
                        return map.setView(vi.center, vi.zoom || 0, options);
                    }
                }
                catch (e) {
                    // The map rejected the saved view. Try the supplied default below.
                }
                map.isViewportRestored = map._viewRestored = false;
                if ('storage' === isRestored) {
                    try {
                        window.localStorage.removeItem(selectStorageKey(storageKey));
                    }
                    catch {
                        // A failed cleanup must not prevent the default view from loading.
                    }
                }
            }
            if (defViewport) {
                try {
                    if (defViewport instanceof L.LatLngBounds
                        || (Array.isArray(defViewport) && defViewport.length === 2 && Array.isArray(defViewport[1]))) {
                        return map.fitBounds(defViewport, options);
                    }
                    let defCenter;
                    let defZoom = 0;
                    if ('center' in defViewport) {
                        defCenter = defViewport.center;
                        defZoom = defViewport.zoom || 0;
                    }
                    else if ('lat' in defViewport && 'lng' in defViewport) {
                        defCenter = [defViewport.lat, defViewport.lng];
                        defZoom = defViewport.zoom || 0;
                    }
                    else if (Array.isArray(defViewport) && defViewport.length >= 2) {
                        defCenter = defViewport.slice(0, 2);
                        if (defViewport.length === 3) {
                            defZoom = defViewport[2] ?? 0;
                        }
                    }
                    if (defCenter) {
                        map.setView(defCenter, defZoom, options);
                    }
                }
                catch (e) {
                    console.error('Invalid default map bounds', defViewport);
                }
            }
            return map;
        },
        latLngToStr: function (latLng, numClass) {
            return latLngToStr(latLng, numClass);
        }
    });
}
// Classic Mapbox integration keeps its LngLatBounds objects. The standalone
// binding below can use coordinate arrays without importing a map library.
export function installMapbox(namespace) {
    const scope = namespace;
    scope.getViewportInfo = (map, bounds) => getViewportInfo(map, bounds, scope.LngLatBounds);
    scope.trackViewport = trackViewport;
    scope.restoreViewport = (fallback, centerZoom, key, noHash, leaflet) => restoreSavedViewport(fallback, centerZoom, key, noHash, leaflet, scope.LngLatBounds);
    scope.getStraightBounds = getStraightBounds;
    scope.latLngToStr = latLngToStr;
    scope.applyViewport = (map, view, options = { animate: false }) => {
        if (typeof view === 'string') {
            view = scope.getViewportInfo(view);
        }
        if (!view) {
            return;
        }
        const camera = { ...options, ...view };
        if (view.bounds) {
            map.fitBounds(view.bounds, camera);
        }
        else if (view.zoom !== undefined) {
            map.easeTo(camera);
        }
    };
}
// Attach to an existing map without installing methods on its prototype.
// Each subscription owns its last saved value, including after a React remount.
export function bindViewport(map, options = {}) {
    const { isCenterZoom = true, storageKey, noHashline = false, restore = true } = options;
    const leaflet = typeof map.getPitch !== 'function';
    const state = {};
    const view = restore && restoreSavedViewport(null, isCenterZoom, storageKey, noHashline, leaflet);
    if (view) {
        if (view.bounds) {
            map.fitBounds(view.bounds, { animate: false });
            if (!leaflet) {
                map.jumpTo({ bearing: view.bearing, pitch: view.pitch });
            }
        }
        else if (leaflet) {
            map.setView(view.center, view.zoom, { animate: false });
        }
        else {
            map.jumpTo(view);
        }
    }
    const save = () => trackViewport(map, isCenterZoom, storageKey, noHashline, state);
    const endEvent = leaflet ? 'unload' : 'remove';
    function dispose() {
        map.off('moveend', save);
        map.off(endEvent, dispose);
        window.removeEventListener('beforeunload', save);
    }
    map.on('moveend', save);
    map.on(endEvent, dispose);
    window.addEventListener('beforeunload', save);
    return dispose;
}
