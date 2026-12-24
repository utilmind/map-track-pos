/*!
 * map-track-pos 1.1.0 | https://github.com/utilmind/map-track-pos
 * Copyright (c) 2019-2026 Oleksii Kuznietsov | MIT License
 */

export interface ViewportOptions {
    /** Defaults to 'map-pos'. Use false to disable localStorage. */
    storageKey?: string | boolean;
    /** Defaults to true. Set to false to save bounds. */
    isCenterZoom?: boolean;
    /** Disable reads and writes to the URL hash. */
    noHashline?: boolean;
    /** Set to false to leave the initial camera to the application. */
    restore?: boolean;
}

export interface MapViewport {
    center?: [number, number];
    zoom?: number;
    bounds?: [[number, number], [number, number]];
    bearing?: number;
    pitch?: number;
}

export interface MapViewportOptions {
    storageKey?: string | boolean;
    mode?: 'bounds' | 'center-zoom';
    syncHash?: boolean;
}

type Point = [number, number];
type Corners = [Point, Point];
type LatLng = { lat: number; lng: number };
type StorageKey = string | boolean;
type BoundsConstructor = new (bounds: Corners) => MapboxBounds;

interface MapboxBounds {
    toArray?(): number[][];

    getSouthWest(): LatLng;

    getNorthEast(): LatLng;
}

interface LeafletBounds {
    getNorthWest(): LatLng;

    getSouthEast(): LatLng;
}

interface BaseMap {
    getCenter(): LatLng;

    getZoom(): number;

    getContainer(): { offsetWidth: number };

    on(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown;

    off(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown;

    fitBounds(bounds: Corners, options: { animate: boolean }): unknown;
}

interface LeafletMap extends BaseMap {
    getPitch?: never;

    getBounds(): LeafletBounds;

    setView(center: Point, zoom: number, options: { animate: boolean }): unknown;
}

interface MapboxMap extends BaseMap {
    getBounds(): MapboxBounds | Corners | null;

    getPitch(): number;

    getBearing(): number;

    setPitch(value: number): unknown;

    setBearing(value: number): unknown;

    jumpTo(camera: MapViewport): unknown;
}

export type ViewportMap = LeafletMap | MapboxMap;

interface ViewInfo {
    center?: Point | LatLng;
    zoom?: number;
    lat?: number;
    lng?: number;
    bounds?: Corners | LeafletBounds | MapboxBounds | null;
    straightBounds?: Corners | MapboxBounds;
    bearing?: number;
    pitch?: number;
    isMoved?: boolean;
    restored?: string;
    latNW?: number;
    lngNW?: number;
    latSE?: number;
    lngSE?: number;
    latSW?: number;
    lngSW?: number;
    latNE?: number;
    lngNE?: number;
    slatSW?: number;
    slngSW?: number;
    slatNE?: number;
    slngNE?: number;

    toString(isCenterZoom?: boolean): string | undefined;
}

interface TrackingState {
    _lastViewport?: ViewInfo;
    _lastVStr?: string;
}

type LeafletDefault = LeafletBounds | Corners | [number, number, number?]
    | (LatLng & { zoom?: number }) | { center: unknown; zoom?: number };

interface ClassicOptions extends ViewportOptions {
    storageName?: StorageKey;
    track?: boolean;
    animate?: boolean | number;
}

interface ClassicLeafletMap extends LeafletMap, TrackingState {
    _mapTrackPosHandler?: () => void;
    _viewRestored?: string | false;
    isViewportRestored: string | false;

    once(event: 'unload', listener: () => void): unknown;

    fitBounds(bounds: unknown, options: ClassicOptions): this;

    setView(center: unknown, zoom: number, options: ClassicOptions): this;
}

type LeafletNamespace = { Map: unknown } | { LeafletMap: unknown };

interface ClassicMapbox {
    LngLatBounds: BoundsConstructor;
    trackViewport: typeof trackViewport;
    getStraightBounds: typeof getStraightBounds;
    latLngToStr: typeof latLngToStr;

    getViewportInfo(map: ViewportMap | string, bounds?: boolean | number): ViewInfo | false;

    restoreViewport(
        fallback: unknown,
        centerZoom?: boolean,
        key?: StorageKey,
        noHash?: boolean,
        leaflet?: boolean
    ): unknown;

    applyViewport(
        map: MapboxMap & { easeTo(camera: ViewInfo): unknown },
        view: ViewInfo | string | false,
        options?: { animate: boolean }
    ): void;
}

const defStorageKey = 'map-pos';
const defIsCenterZoom = true;
const hashDelimiter = '&';
// A quick reload can leave the URL one move behind the stored view.
const storagePriorityMs = 5000;

// Hidden map tabs must not overwrite the visible map's position.
function isVisible(el: { offsetWidth: number } | null) {
    return !!el && el.offsetWidth > 0;
}

function updateHash(hash: string | undefined, noHashline?: boolean) {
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
function getStraightBounds(map: MapboxMap) {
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
    } finally {
        try {
            map.setBearing(bearing);
            map.setPitch(pitch);
        } finally {
            measuring.delete(map);
        }
    }
}

function boundsArray(bounds: MapboxBounds | Corners) {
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

function parseNumber(value: string) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
        return NaN;
    }
    const n = Number(value);
    return isFinite(n) ? n : NaN;
}

function parseLongitude(value: string, manual?: boolean) {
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
function parseViewport(hash: string, leaflet?: boolean, Bounds?: BoundsConstructor, manual?: boolean): ViewInfo | false {
    if (hashDelimiter) {
        hash = hash.split(hashDelimiter, 1)[0];
    }
    const parts = hash.replace(/^#/, '').replace(/%2C/gi, ',').split(',');
    const lat = parseNumber(parts[0]);
    let view: ViewInfo;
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
        } else if (tag === 'p') {
            pitch = value;
        } else {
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
    } else {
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
        } else {
            const bounds: Corners = [[oppositeLng, south], [lng, lat]];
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
function getViewportInfo(
    map: (ViewportMap & TrackingState) | string,
    needBounds?: boolean | number,
    Bounds?: BoundsConstructor,
    manual?: boolean
): ViewInfo | false {
    let rslt: ViewInfo | false;
    let isLeaflet: boolean;
    let bounds: ViewInfo['bounds'];
    let boundsArr: number[][];

    const isRecover = 'string' === typeof map;

    if (isRecover) {
        isLeaflet = !!needBounds;
        rslt = parseViewport(map, isLeaflet, Bounds, manual);
        if (!rslt) {
            return false;
        }
        bounds = rslt.bounds;
        needBounds = !!bounds;
    } else {
        isLeaflet = (undefined === map.getPitch);
        const center = map.getCenter(),
            zoom = map.getZoom(),
            lastView = map._lastViewport;

        rslt = {
            zoom: zoom,
            center: center,
            lat: center.lat,
            lng: center.lng,

            // Resizing a Mapbox container can fire moveend without moving the camera.
            isMoved: lastView && (center.lat !== lastView.lat || center.lng !== lastView.lng || zoom !== lastView.zoom),
        };

        if (needBounds) {
            bounds = rslt.bounds = map.getBounds();
            if (isLeaflet) {
                const corners = bounds as LeafletBounds;
                const nw = corners.getNorthWest();
                const se = corners.getSouthEast();

                rslt.latNW = nw.lat;
                rslt.lngNW = nw.lng;
                rslt.latSE = se.lat;
                rslt.lngSE = se.lng;
            }
        }

        if (!isLeaflet) {
            const camera = map as MapboxMap;
            rslt.bearing = camera.getBearing();
            rslt.pitch = camera.getPitch();
        }
    }

    if (!isLeaflet && needBounds) {
        // Mapbox returns [southwest, northeast], each in longitude-first order.
        if (!bounds) {
            return false;
        }
        boundsArr = boundsArray(bounds as MapboxBounds | Corners);
        rslt.latSW = boundsArr[0][1];
        rslt.lngSW = boundsArr[0][0];
        rslt.latNE = boundsArr[1][1];
        rslt.lngNE = boundsArr[1][0];

        if (isRecover || (typeof needBounds === 'number' && needBounds < 0)) {
            if (!isRecover && (0 !== rslt.bearing || 0 !== rslt.pitch)) {
                bounds = getStraightBounds(map as MapboxMap);
                if (!bounds) {
                    return false;
                }
                boundsArr = boundsArray(bounds);
            }

            rslt.straightBounds = bounds as MapboxBounds | Corners;
            rslt.slatSW = boundsArr[0][1];
            rslt.slngSW = boundsArr[0][0];
            rslt.slatNE = boundsArr[1][1];
            rslt.slngNE = boundsArr[1][0];
        }
    }

    // Return the viewport segment without the leading # or any form fields.
    rslt.toString = function (isCenterZoom) {
        const v = this;
        let value: string;
        if (v.lat !== undefined && (isCenterZoom || !v.bounds)) {
            value = v.lat + ',' + v.lng + ',' + v.zoom + 'z';
        } else if (v.latNW !== undefined) {
            value = v.latNW + ',' + v.lngNW + 'x' + v.latSE + ',' + v.lngSE;
        } else if (v.slatNE !== undefined) {
            value = v.slatNE + ',' + v.slngNE + 'x' + v.slatSW + ',' + v.slngSW;
        } else if (v.latNE !== undefined) {
            value = v.latNE + ',' + v.lngNE + 'x' + v.latSW + ',' + v.lngSW;
        } else {
            return;
        }
        return value + (v.bearing ? ',' + v.bearing + 'b' : '')
                     + (v.pitch ? ',' + v.pitch + 'p' : '');
    };

    return rslt;
}

function selectStorageKey(storageKey?: StorageKey) {
    return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey;
}

// Call once per moveend. Skip hidden maps and temporary camera changes.
function trackViewport(
    map: ViewportMap & TrackingState,
    isCenterZoom?: boolean,
    storageKey?: StorageKey,
    noHashline?: boolean,
    state: TrackingState = map
) {
    if (!measuring.has(map)
            && isVisible(map.getContainer())) {

        if (undefined === isCenterZoom) {
            isCenterZoom = defIsCenterZoom;
        }

        const vi = getViewportInfo(map, isCenterZoom ? 0 : -1),
            vis = vi && vi.toString(isCenterZoom);
        if (!vi || !vis) {
            return;
        }

        if (vis !== state._lastVStr) {
            updateHash(vis, noHashline);

            if (undefined === storageKey || storageKey) {
                try {
                    // The timestamp lets a recent save take precedence during a reload.
                    window.localStorage.setItem(selectStorageKey(storageKey), vis + '|' + Date.now());
                } catch (err) {
                    // Storage may be blocked or full. URL tracking still works.
                }
            }

            state._lastViewport = vi;
            state._lastVStr = vis;
        }

        return vi;
    }
}

function readStoredViewport(key?: StorageKey) {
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
    } catch {
        return null;
    }
}

// The classic API uses the default when the preferred source is malformed.
// The manual Mapbox API tries the other source first.
function restoreSavedViewport<T>(
    defViewport: T,
    isCenterZoom?: boolean,
    storageKey?: StorageKey,
    noHashline?: boolean,
    isLeaflet?: boolean,
    Bounds?: BoundsConstructor, manual = false
): ViewInfo | T {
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
export function restoreMapViewport(
    defaultView: MapViewport, { mode, storageKey, syncHash = true }: MapViewportOptions = {}
): MapViewport {
    if (typeof window === 'undefined') {
        return { ...defaultView };
    }

    const view = restoreSavedViewport(null, mode !== 'bounds', storageKey, !syncHash, false, undefined, true);
    if (!view) {
        return { ...defaultView };
    }

    // Without a bounds constructor the parser always returns coordinate arrays.
    const { center, zoom, bounds, bearing, pitch } = view as MapViewport;
    return bounds ? { bounds, bearing, pitch } : { center, zoom, bearing, pitch };
}

const manualStates = new WeakMap<ViewportMap, TrackingState>();

// For applications that already own the moveend listener.
export function trackMapViewport(map: ViewportMap, { mode, storageKey, syncHash = true }: MapViewportOptions = {}): void {
    if (typeof window === 'undefined') {
        return;
    }
    if (!manualStates.has(map)) {
        manualStates.set(map, {});
    }

    trackViewport(map, mode !== 'bounds', storageKey, !syncHash, manualStates.get(map));
}

function latLngToStr(latLng: LatLng | Point, numClass?: string) {
    const lat = 'lat' in latLng ? latLng.lat : latLng[0];
    const lng = 'lng' in latLng ? latLng.lng : latLng[1];
    const numClassStart = numClass ? '<span class="' + numClass + '">' : '',
        numClassEnd = numClass ? '</span>' : '';

    return numClassStart + Math.abs(+lat.toFixed(3)) + numClassEnd + '°' + (lat > 0 ? 'N' : 'S') + ' / '
         + numClassStart + Math.abs(+lng.toFixed(3)) + numClassEnd + '°' + (lng > 0 ? 'E' : 'W');
}

export function installLeaflet(namespace: LeafletNamespace): void {
    const L = namespace as {
        LeafletMap?: { include(methods: object): void };
        Map: { include(methods: object): void };
        LatLngBounds: new (...args: never[]) => LeafletBounds;
    };
    const MapClass = L.LeafletMap || L.Map;
    MapClass.include({

        // Set after restoration to "hash", "storage" or false for the default view.
        _viewRestored: undefined,
        isViewportRestored: false,

        isVisible: function (this: ClassicLeafletMap) {
            return isVisible(this.getContainer());
        },

        getViewportInfo: function (this: ClassicLeafletMap, needBounds?: boolean | number, bounds?: BoundsConstructor) {
            return getViewportInfo(this, needBounds, bounds);
        },

        // Restore a center or bounds and return the map for chaining.
        // Set track to false to manage moveend events in the application.
        restoreViewport: function (this: ClassicLeafletMap, defViewport?: LeafletDefault, options?: ClassicOptions | number) {
            // In map-track-pos 1.0, callers passed the zoom as a separate argument.
            if (typeof options === 'number' || arguments.length > 2) {
                defViewport = { center: defViewport, zoom: options as number };
                options = arguments[2] as ClassicOptions | undefined;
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
                } catch (e) {
                    // The map rejected the saved view. Try the supplied default below.
                }

                map.isViewportRestored = map._viewRestored = false;
                if ('storage' === isRestored) {
                    window.localStorage.removeItem(selectStorageKey(storageKey));
                }
            }

            if (defViewport) {
                try {
                    if (defViewport instanceof L.LatLngBounds
                            || (Array.isArray(defViewport) && defViewport.length === 2 && Array.isArray(defViewport[1]))) {
                        return map.fitBounds(defViewport, options);
                    }

                    let defCenter: unknown;
                    let defZoom = 0;

                    if ('center' in defViewport) {
                        defCenter = defViewport.center;
                        defZoom = defViewport.zoom || 0;
                    } else if ('lat' in defViewport && 'lng' in defViewport) {
                        defCenter = [defViewport.lat, defViewport.lng];
                        defZoom = defViewport.zoom || 0;
                    } else if (Array.isArray(defViewport) && defViewport.length >= 2) {
                        defCenter = defViewport.slice(0, 2);
                        if (defViewport.length === 3) {
                            defZoom = defViewport[2] ?? 0;
                        }
                    }

                    if (defCenter) {
                        map.setView(defCenter, defZoom, options);
                    }

                } catch (e) {
                    console.error('Invalid default map bounds', defViewport);
                }
            }

            return map;
        },

        latLngToStr: function (latLng: Point | LatLng, numClass?: string) {
            return latLngToStr(latLng, numClass);
        }

    });

}

// Classic Mapbox integration keeps its LngLatBounds objects. The standalone
// binding below can use coordinate arrays without importing a map library.
export function installMapbox(namespace: { LngLatBounds: unknown }): void {
    const scope = namespace as ClassicMapbox;
    scope.getViewportInfo = (map, bounds) => getViewportInfo(map, bounds, scope.LngLatBounds);
    scope.trackViewport = trackViewport;
    scope.restoreViewport = (fallback, centerZoom, key, noHash, leaflet) =>
        restoreSavedViewport(fallback, centerZoom, key, noHash, leaflet, scope.LngLatBounds);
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
            map.fitBounds(view.bounds as Corners, camera);
        } else if (view.zoom !== undefined) {
            map.easeTo(camera);
        }
    };
}

// Attach to an existing map without installing methods on its prototype.
// Each subscription owns its last saved value, including after a React remount.
export function bindViewport(map: ViewportMap, options: ViewportOptions = {}): () => void {
    const { isCenterZoom = true, storageKey, noHashline = false, restore = true } = options;
    const leaflet = typeof map.getPitch !== 'function';
    const state = {};
    const view = restore && restoreSavedViewport(
        null, isCenterZoom, storageKey, noHashline, leaflet
    ) as MapViewport | null;

    if (view) {
        if (view.bounds) {
            map.fitBounds(view.bounds, { animate: false });
            if (!leaflet) {
                map.jumpTo({ bearing: view.bearing, pitch: view.pitch });
            }
        } else if (leaflet) {
            map.setView(view.center!, view.zoom!, { animate: false });
        } else {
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
