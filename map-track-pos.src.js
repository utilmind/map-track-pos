/*!
 * map-track-pos 1.1.0 | https://github.com/utilmind/map-track-pos
 * Copyright (c) 2020-2026 Oleksii Kuznietsov | MIT License
 */

const defStorageKey = 'map-pos';
const defIsCenterZoom = true;
const hashDelimiter = '&';
// A quick reload can leave the URL one move behind the stored view.
const storagePriorityMs = 5000;

// Hidden map tabs must not overwrite the visible map's position.
function isVisible(el) {
    return 0 < el.offsetWidth;
}

function updateHash(hash, noHashline) {
    if (hash && !noHashline) {
        if (hashDelimiter) {
            // FormSaver and other tools can use the rest of the hash.
            var i, existingHash = window.location.hash;
            if (existingHash && (-1 !== (i = existingHash.indexOf(hashDelimiter)))) {
                hash += existingHash.slice(i);
            }
        }

        // Keep router state and avoid adding a history entry for every move.
        const { origin, pathname, search } = window.location;
        window.history.replaceState(window.history.state, '', origin + pathname + search + '#' + hash);
    }
}

// Measure Mapbox bounds without rotation or tilt.
function getStraightBounds(map) {
    var saveBearing = map.getBearing(),
        savePitch = map.getPitch(),
        isTilt = 0 !== saveBearing || 0 !== savePitch,
        resultBounds;

    if (isTilt) {
        // Changing the camera can fire moveend recursively.
        map._busyStraightBounds = 1;
        map.setBearing(0)
            .setPitch(0);
    }
    resultBounds = map.getBounds();
    if (isTilt) {
        map.setBearing(saveBearing)
            .setPitch(savePitch);
        map._busyStraightBounds = 0;
    }

    return resultBounds;
}

function parseNumber(value) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return NaN;
    var n = Number(value);
    return isFinite(n) ? n : NaN;
}

function parseLongitude(value) {
    var lng = parseNumber(value) % 360;
    if (lng > 180) return lng - 360;
    if (lng < -180) return lng + 360;
    return lng === 0 ? 0 : lng;
}

// Read the first hash segment. Each coordinate pair is latitude first.
function parseViewport(hash, leaflet, Bounds) {
    if (hashDelimiter) hash = hash.split(hashDelimiter, 1)[0];
    var parts = hash.replace(/^#/, '').replace(/%2C/gi, ',').split(','),
        lat = parseNumber(parts[0]),
        lng, zoom, south, oppositeLng, bounds, view,
        bearing = 0, pitch = 0, i = 3;

    if (parts.length < 3 || !isFinite(lat) || Math.abs(lat) > 86) return false;
    if (parts[i] && /b$/i.test(parts[i])) bearing = parseNumber(parts[i++].slice(0, -1));
    if (parts[i] && /p$/i.test(parts[i])) pitch = parseNumber(parts[i++].slice(0, -1));
    if (i !== parts.length || !isFinite(bearing) || !isFinite(pitch)) return false;

    var pair = parts[1].split('x');
    lng = parseLongitude(pair[0]);
    if (!isFinite(lng)) return false;
    if (pair.length === 1) {
        if (!/z$/i.test(parts[2])) return false;
        zoom = parseNumber(parts[2].slice(0, -1));
        if (!isFinite(zoom)) return false;
        view = { center: leaflet ? [lat, lng] : [lng, lat], zoom: zoom, lat: lat, lng: lng };
    } else {
        if (pair.length !== 2) return false;
        south = parseNumber(pair[1]);
        oppositeLng = parseLongitude(parts[2]);
        if (!isFinite(south) || Math.abs(south) > 86 || !isFinite(oppositeLng)) return false;
        // Leaflet uses NW/SE in the hash. Mapbox uses NE/SW and expects [lng, lat].
        if (leaflet) {
            view = {
                bounds: [[lat, lng], [south, oppositeLng]],
                latNW: lat, lngNW: lng, latSE: south, lngSE: oppositeLng
            };
        } else {
            bounds = [[oppositeLng, south], [lng, lat]];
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
function getViewportInfo(map, needBounds, Bounds) {
    var rslt, isLeaflet,
        bounds,
        boundsArr,
        isRecover = 'string' === typeof map;

    if (isRecover) {
        isLeaflet = needBounds;
        rslt = parseViewport(map, isLeaflet, Bounds);
        if (!rslt) return false;
        bounds = rslt.bounds;
        needBounds = !!bounds;
    }else {
        isLeaflet = (undefined === map.getPitch);
        var center = map.getCenter(),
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
                var nw = bounds.getNorthWest(),
                    se = bounds.getSouthEast();

                rslt.latNW = nw.lat;
                rslt.lngNW = nw.lng;
                rslt.latSE = se.lat;
                rslt.lngSE = se.lng;
            }
        }

        if (!isLeaflet) {
            rslt.bearing = map.getBearing(),
            rslt.pitch = map.getPitch();
        }
    }

    if (!isLeaflet && needBounds) {
        // Mapbox returns [southwest, northeast], each in longitude-first order.
        boundsArr = Array.isArray(bounds) ? bounds : bounds.toArray();
        rslt.latSW = boundsArr[0][1];
        rslt.lngSW = boundsArr[0][0];
        rslt.latNE = boundsArr[1][1];
        rslt.lngNE = boundsArr[1][0];

        if (isRecover || 0 > needBounds) {
            if (!isRecover && (0 !== rslt.bearing || 0 !== rslt.pitch)) {
                bounds = getStraightBounds(map);
                boundsArr = bounds.toArray();
            }

            rslt.straightBounds = bounds;
            rslt.slatSW = boundsArr[0][1];
            rslt.slngSW = boundsArr[0][0];
            rslt.slatNE = boundsArr[1][1];
            rslt.slngNE = boundsArr[1][0];
        }
    }

    // Return the viewport segment without the leading # or any form fields.
    rslt.toString = function(isCenterZoom) {
        var v = this, value;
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

function selectStorageKey(storageKey) {
    return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey;
}

// Call once per moveend. Skip hidden maps and temporary camera changes.
function trackViewport(map, isCenterZoom, storageKey, noHashline, state = map) {
    if (!map._busyStraightBounds
            && isVisible(map.getContainer())) {

        if (undefined === isCenterZoom) {
            isCenterZoom = defIsCenterZoom;
        }

        var vi = getViewportInfo(map, isCenterZoom ? 0 : -1),
            vis = vi.toString(isCenterZoom);

        if (vis !== state._lastVStr) {
            updateHash(vis, noHashline);

            if (undefined === storageKey || storageKey) {
                try {
                    // The timestamp lets a recent save take precedence during a reload.
                    window.localStorage.setItem(selectStorageKey(storageKey), vis + '|' + new Date().getTime());
                }catch(err) {
                    // Storage may be blocked or full. URL tracking still works.
                }
            }

            state._lastViewport = vi;
            state._lastVStr = vis;
        }

        return vi;
    }
}

// Detect the input format from the saved value. isCenterZoom controls output only.
function restoreSavedViewport(defViewport, isCenterZoom, storageKey, noHashline, isLeaflet, Bounds) {
    var vi, ts,
        hashCoords = noHashline ? 0 : window.location.hash;

    if (storageKey || storageKey === undefined) {
        try {
            if ((storageKey = window.localStorage.getItem(selectStorageKey(storageKey)))
                    && (storageKey = storageKey.split('|'))) {
                ts = parseInt(storageKey[1]);
                storageKey = storageKey[0];
            }

        }catch(err) {
            storageKey = null;
        }
    }

    // Use the hash unless a recent storage entry takes priority.
    if ((!ts || (ts + storagePriorityMs < new Date().getTime()))
            && hashCoords && ('#' === hashCoords[0])) {

        if (vi = getViewportInfo(hashCoords.slice(1), isLeaflet, Bounds)) {
            vi.restored = 'hash';
        }
    }else if (storageKey) {
        if (vi = getViewportInfo(storageKey, isLeaflet, Bounds)) {
            vi.restored = 'storage';

            updateHash(vi.toString(undefined === isCenterZoom ? defIsCenterZoom : isCenterZoom), noHashline);
        }
    }

    return vi || defViewport;
}

function latLngToStr(latLng, numClass) {
    var lat = latLng.lat === undefined ? latLng[0] : latLng.lat,
        lng = latLng.lng === undefined ? latLng[1] : latLng.lng,
        numClassStart = numClass ? '<span class="' + numClass + '">' : '',
        numClassEnd = numClass ? '</span>' : '';

    return numClassStart + Math.abs(lat.toFixed(3)) + numClassEnd + '°' + (lat > 0 ? 'N' : 'S') + ' / '
         + numClassStart + Math.abs(lng.toFixed(3)) + numClassEnd + '°' + (lng > 0 ? 'E' : 'W');
}

export function installLeaflet(L) {
    var MapClass = L.LeafletMap || L.Map;
    MapClass.include({

        // Set after restoration to "hash", "storage" or false for the default view.
        _viewRestored: undefined,
        isViewportRestored: false,

        isVisible: function() {
            return isVisible(this.getContainer());
        },

        getViewportInfo: function(needBounds, bounds) {
            return getViewportInfo(this, needBounds, bounds);
        },

        // Restore a center or bounds and return the map for chaining.
        // Set track to false to manage moveend events in the application.
        restoreViewport: function(defViewport, options) {
            // In map-track-pos 1.0, callers passed the zoom as a separate argument.
            if (typeof options === 'number' || arguments.length > 2) {
                defViewport = { center: defViewport, zoom: options };
                options = arguments[2];
            }
            if (!options) {
                options = { animate: 0 };
            }

            var map = this,

                isCenterZoom = options.isCenterZoom,
                storageKey = options.storageKey === undefined ? options.storageName : options.storageKey,
                noHashline = options.noHashline,

                vi = restoreSavedViewport(undefined,
                                        isCenterZoom,
                                        storageKey,
                                        noHashline,
                                        1),

                isRestored = vi && vi.restored || false;

            if (options.track !== false && !map._mapTrackPosHandler
                    && (!noHashline || storageKey || storageKey === undefined)) {

                var trackViewportChanges = function() {
                        trackViewport(map, isCenterZoom, storageKey, noHashline);
                    };

                map._mapTrackPosHandler = trackViewportChanges;
                map.on('moveend', trackViewportChanges);
                // Capture the current view if the page closes during an animation.
                window.addEventListener('beforeunload', trackViewportChanges);

                map.once('unload', function() {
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
                }catch(e) {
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
                            || (2 === defViewport.length && Array.isArray(defViewport[1]))) {
                        return map.fitBounds(defViewport, options);
                    }

                    var defCenter,
                        defZoom = 0;

                    if (defViewport.center) {
                        defCenter = defViewport.center;
                        if (defViewport.zoom) {
                            defZoom = defViewport.zoom;
                        }
                    }else if (('lat' in defViewport) && ('lng' in defViewport)) {
                        defCenter = [defViewport.lat, defViewport.lng];
                        if (defViewport.zoom) {
                            defZoom = defViewport.zoom;
                        }
                    }else if (2 <= defViewport.length) {
                        defCenter = defViewport.slice(0, 2);
                        if (3 === defViewport.length) {
                            defZoom = defViewport[2];
                        }
                    }

                    if (defCenter) {
                        map.setView(defCenter, defZoom, options);
                    }

                }catch(e) {
                    console.error('Invalid default map bounds', defViewport);
                }
            }

            return map;
        },

        latLngToStr: function(latLng, numClass) {
            return latLngToStr(latLng, numClass);
        }

    });

}

// Classic Mapbox integration keeps its LngLatBounds objects. The standalone
// binding below can use coordinate arrays without importing a map library.
export function installMapbox(scope) {
    scope.getViewportInfo = (map, bounds) => getViewportInfo(map, bounds, scope.LngLatBounds);
    scope.trackViewport = trackViewport;
    scope.restoreViewport = (fallback, centerZoom, key, noHash, leaflet) =>
        restoreSavedViewport(fallback, centerZoom, key, noHash, leaflet, scope.LngLatBounds);
    scope.getStraightBounds = getStraightBounds;
    scope.latLngToStr = latLngToStr;
    scope.applyViewport = (map, view, options = { animate: false }) => {
        if (typeof view === 'string') view = scope.getViewportInfo(view);
        if (!view) return;
        const camera = { ...options, ...view };
        if (view.bounds) map.fitBounds(view.bounds, camera);
        else if (view.zoom !== undefined) map.easeTo(camera);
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
            if (!leaflet) map.jumpTo({ bearing: view.bearing, pitch: view.pitch });
        } else if (leaflet) {
            map.setView(view.center, view.zoom, { animate: false });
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
