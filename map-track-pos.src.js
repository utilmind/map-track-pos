/*
 * map-track-pos 1.0.0, A set of functions to store and restore the last viewed position or viewport into browser's localStorage.
 * (c) 2019-2024 https://github.com/utilmind
 */

// ================
// ES6
// import mapboxgl from "mapbox-gl";

// ================
// ES5

(function(undefined) {
    var defStorageKey = 'map-pos',
        defIsCenterZoom = 1, // 0/FALSE = positioning by NExSW points. 1/TRUE = positioning by central point + zoom level.
        hashDelimiter = '&', // we preserve everything in hash line after the first occurrence of this delimiter. Set it to FALSE to not use it.

        storagePriorityMs = 5000, // milliseconds. // AK 2021-12-11: if page refreshed (by F5 for example), #hash in the address line not updating immediately. So coordinates in storage should have higher priority during N ms.

        isLeaflet = 'object' === typeof L,


        // @private functions
        // ==================

        isVisible = function(el) {
            return 0 < el.offsetWidth; // it's better than jQuery's selector is(":visible"). Invisible elements have 0 offsetWidth and offsetHeight. (Don't check offsetLeft/Top, they can be 0)
        },

        updateHash = function(hash, noHashline) {
            /* AK: commented because there is no real usage for this event.
                // just dispatchEvent compatible with IE. If you don't need IE -- no need to use it.
                var ieEvent = function(targetObj,  // window, document, etc
                                        eventName, // string
                                        params) {  // any type
                        var event;

                        if ('function' === typeof Event) { // modern browsers
                            event = new CustomEvent(eventName, params ? { detail: params } : null);
                        }else { // IE
                            event = document.createEvent('CustomEvent');
                            event.initEvent(eventName, true, true, targetObj);
                            if (params) event.detail = params;
                        }
                        targetObj.dispatchEvent(event);
                    };
                ieEvent(window, 'map-track-pos', hash);
            */

            if (hash && !noHashline) {
                if (hashDelimiter) {
                    var i, existingHash = location.hash; // remove first # from existing hash
                    if (existingHash && (-1 !== (i = existingHash.indexOf(hashDelimiter)))) {
                        hash += existingHash.slice(i);
                    }
                }

                // WARNING 11.12.2021: #hash updates not immediately. If browser window receives 'beforeunload', the #hash updating to late to be actually updated before the page refresh.
                // So we're setting up the kludge, timestamp of last occurrence of 'beforeunload', to use value in localStorage as priority.

                history.replaceState(null, null, location.origin + location.pathname + location.search + '#' + hash);
            }
            // WARNING: On 13.02.2021 cursor flicker on replaceState(). Changes to default state for a moment. This is known bug described at https://bugs.chromium.org/p/chromium/issues/detail?id=1128213
            // StackOverflow discussion: https://stackoverflow.com/questions/35524886/custom-cursor-blinking-when-using-window-history-replacestate
        },

        // MapBox only! (AK: we have duplicate in "map-export.js")
        // It's map.getBounds(), when both Bearing and Pitch is 0. This is quite good way to save and restore exact bounding box.
        getStraightBounds = function(map) {
            var saveBearing = map.getBearing(),
                savePitch = map.getPitch(),
                isTilt = 0 !== saveBearing || 0 !== savePitch,
                resultBounds;

            if (isTilt) {
                // AK 2021-01-28: I wish we could cancel bubbling on the 'moveend' event! But we can't. :(
                // So let's cancel handling of the event in their handlers. We'll watch for _busyStraightBounds property.
                // map.on('moveend', stopPropagationEvent);

                map._busyStraightBounds = 1; // MUTATION of map. will help us to block odd 'moveend'/'zoomend' events
                map.setBearing(0)
                    .setPitch(0);
            }
            resultBounds = map.getBounds();
            if (isTilt) {
                map.setBearing(saveBearing)
                    .setPitch(savePitch);
                map._busyStraightBounds = 0; // MUTATION of map.
            }

            return resultBounds;
        },

        getViewportInfo = function(map, // either map, or string argument (#hashline)
            // if this argument has string type, we're retrieving parameters from the string, instead of map
                                needBounds) { // OR isLeaflet, in case if map (1st argument) is a #hashline.
                                              // Negative value (-1) returns straightBounds (supported in mapBox only)
            var rslt,
                bounds,
                boundsArr,
                isRecover = 'string' === typeof map;

            // getting from input string...
            if (isRecover) {
                var isLeaflet = needBounds,

                    fl0at = function(v) {
                        return parseFloat(v);
                    },

                    getCoordVal = function(index, expectingLastChar) {
                        var r = 0;
                        return (undefined !== map[index])
                                && (expectingLastChar === map[index][map[index].length-1].toLowerCase())
                                && (r = map[index].slice(0, -1))
                                && !isNaN(r) ? fl0at(r) : 0;
                    },

                    // returns fixed lng or FALSE if incorrect format.
                    isValidLatLng = function(lat, lng) {
                        // AK 2020-08-11: TODO watch limitRegionBounds and do autoCenterBounds.
                        if (lat < -86 || lat > 86) { // actually 90, but it's center.
                            return false; // incorrect coordinates
                        }

                        if (lng < -180) {
                            lng = lng % 360 + 360; // AK: not the same as %=, don't be confused.
                        }else if (lng > 180) {
                            lng = lng % 360 - 360;
                        }
                        return lng;
                    };

                // remove possible accidental #hash-symbol in the beginning
                if ('#' === map[0]) {
                    map = map.slice(1);
                }
                if (hashDelimiter && (-1 !== (rslt = map.indexOf(hashDelimiter)))) {
                    map = map.slice(0, rslt);
                    rslt = 0; // clean up
                }

                if ((map = map.replace(/%2C/gi, ',') // rare case, when the coordinates are unnecessarily urlescaped. %2C is comma (,)
                              .split(','))
                        && (2 < map.length)
                        && !isNaN(map[0])
                        && (!isNaN(map[1]) || (rslt = map[1].indexOf('x')))) {

                    // it's NE/SW (or NW/SE) coordinates?
                    if (needBounds = 0 < rslt) { // -1 = not found. But we don't need 0 either.
                        rslt = map[1].split('x');
                        if (isNaN(rslt[0]) || isNaN(rslt[1]) || isNaN(map[2])) {
                            return false; // invalid format
                        }
                        var latNE = fl0at(map[0]), // don't be confused. It's mapBox-style points. For Leaflet we're using NW/SE.
                            lngNE = isValidLatLng(latNE, fl0at(rslt[0])),
                            latSW = fl0at(rslt[1]),
                            lngSW = isValidLatLng(latSW, fl0at(map[2]));

                        if (!lngNE || !lngSW) {
                            return false;  // incorrect latitude
                        }
                        if (isLeaflet) {
                            rslt = {
                                bounds: /*L.latLngBounds(*/[ // latLng for Leaflet (BTW it's actually NW/SE)
                                            [latNE, lngNE],
                                            [latSW, lngSW]
                                        ],
                                latNW: latNE,  // attention! NW/SE for Leaflet.
                                lngNW: lngNE,
                                latSE: latSW,
                                lngSE: lngSW
                            };
                        }else {
                            boundsArr = [ // lngLat for MapBox.
                                          // Yes, [0] is SW, [1] is NE. :-/
                                          [lngSW, latSW], // new mapboxgl.LngLat(lngSW, latSW)
                                          [lngNE, latNE] // new mapboxgl.LngLat(lngNE, latNE)
                                        ];

                            rslt = { // (we need initialized rslt anyway)
                                bounds: new mapboxgl.LngLatBounds(boundsArr)
                            }
                        }

                    }else {
                        var lat = fl0at(map[0]),
                            lng = isValidLatLng(lat, fl0at(map[1]));

                        if (!lng)
                            return false; // incorrect lattitude

                        rslt = {
                            center: isLeaflet
                                ? [lat, lng]  // latLng for Leaflet
                                : [lng, lat], // lngLat for MapBox
                            zoom: getCoordVal(2, 'z'),
                            lat: lat,
                            lng: lng
                        };
                    }

                    // finalize restoration. MapBox only. Both centered and 2-point positioning.
                    if (!isLeaflet) {
                        rslt.pitch = getCoordVal(
                            (rslt.bearing = getCoordVal(3, 'b')) // b = bearing
                                ? 4 // if bearing specified, use 4th value.
                                : 3 // No bearing? Use 3rd.
                            , 'p'); // p = pitch
                    }
                }else {
                    return false; // incorrect format
                }
            }else { // map must be specified
                var isLeaflet = (undefined === map.getPitch),
                // getting from map... 'center' and 'zoom' is universal for both Leaflet and MapBox.
                    center = map.getCenter(),
                    zoom = map.getZoom(),
                    lastView = map._lastViewport;

                rslt = {
                    zoom: zoom,
                    center: center, // L.latLng in Leaflet
                    lat: center.lat,
                    lng: center.lng,

                    // isMoved = whether it was moved since previous call of the trackViewport()
                    // This can be used in moveend/zoomend events to make sure whether the map was really moved.
                    // Unfortunately moveend/zoomend in MapBox may be triggered just because the map container become visible on the page.
                    // AND if map._lastViewport is not present, then map not moved. Then we just seeing restored state.
                    isMoved: lastView && (center.lat !== lastView.lat || center.lng !== lastView.lng || zoom !== lastView.zoom),
                };

                if (needBounds) {
                    bounds = rslt.bounds = map.getBounds(); // this also works both for Leaflet and MapBox.
                    if (isLeaflet) {
                        var nw = bounds.getNorthWest(),
                            se = bounds.getSouthEast();

                        rslt.latNW = nw.lat;  // attention! NW/SE for Leaflet, but NE/SW for MapBox!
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

            if (!isLeaflet && needBounds) { // continue mutation. MapBox only.
                if (!isRecover) { // when we restoring saved position, we already have boundsArr
                    boundsArr = bounds.toArray();
                }
                rslt.latSW = boundsArr[0][1]; // [0] = SW, [1] = NE.
                rslt.lngSW = boundsArr[0][0];
                rslt.latNE = boundsArr[1][1]; // swap
                rslt.lngNE = boundsArr[1][0]; // attention! NW/SE for Leaflet, but NE/SW for MapBox!

                if (isRecover || 0 > needBounds) { // -1 == need straightBounds too
                    // get straight bounds or just copy existing values...
                    if (!isRecover && (0 !== rslt.bearing || 0 !== rslt.pitch)) { // need straightBounds
                        bounds = getStraightBounds(map);
                        boundsArr = bounds.toArray();
                    }

                    rslt.straightBounds = bounds;
                    rslt.slatSW = boundsArr[0][1]; // [0] = SW, [1] = NE.
                    rslt.slngSW = boundsArr[0][0];
                    rslt.slatNE = boundsArr[1][1];
                    rslt.slngNE = boundsArr[1][0];
                }
            }

            // AK: I don't want to use Object.assign() and still want this code on IE. So let's simply mutate result object.
            rslt.toString = function(isCenterZoom) {
                var v = this,
                    hasBounds = v.latNE || v.latNW;

                if (v.lat || hasBounds) { // if have coordinates to show
                    return (!hasBounds || (isCenterZoom && v.lat)
                                  // isCenterZoom:
                                ? v.lat + ',' + v.lng + ',' + v.zoom + 'z'
                                  // 2-points:
                                : (undefined === v.slatNE // it's Leaflet or MapBox?
                                    ? v.latNW + ',' + v.lngNW + 'x' + v.latSE + ',' + v.lngSE // Leaflet use NW x SE
                                    : v.slatNE + ',' + v.slngNE + 'x' + v.slatSW + ',' + v.slngSW // MapBox use NE x SW
                                  ))
                        + (v.bearing ? ',' + v.bearing + 'b' : '')
                        + (v.pitch ? ',' + v.pitch + 'p' : '');
                }
            }

            return rslt;
        },

        // Any TRUE but non-string value for `storageKey` will use default storage item name, from `defStorageKey` variable.
        selectStorageKey = function(storageKey) {
            return storageKey && 'string' === typeof storageKey ? storageKey : defStorageKey;
        },

        trackViewport = function(map, isCenterZoom, storageKey, noHashline) {
            if (!map._busyStraightBounds // if not busy
                    && isVisible(map.getContainer())) { // fortunately getContainer() works both for Leaflet and MapBox

                if (undefined === isCenterZoom) {
                    isCenterZoom = defIsCenterZoom;
                }

                var vi = getViewportInfo(map, isCenterZoom ? 0 : -1), // -1 = need straightBounds
                    vis = vi.toString(isCenterZoom);

                if (vis !== map._lastVStr) { // update only if coordinates changed.
                    updateHash(vis, noHashline);

                    if (undefined === storageKey || storageKey) { // if not FALSE/NULL/''.
                        try {
                            // AK 2021-05-14: we don't using any replacement for localStorage here. We trying to use localStorage, but doing nothing if it fails (eg on Brave browser).
                            // AK 2021-12-11: adding timestamp at the end. So if page refreshed in less than N(5?) seconds, value in storage should have higher priority, because #hash in the address bar updating not immediately, or not updating on page refresh.
                            localStorage.setItem(selectStorageKey(storageKey), vis + '|' + new Date().getTime()); // + timestamp
                        }catch(err) {
                            // console.error("Can't write to localStorage."); // localStorage blocked by paranoiac browser, like Brave with default settings
                        }
                    }

                    // MUTATIONS of map object.
                    map._lastViewport = vi;
                    map._lastVStr = vis;
                }

                // return viewPortInfo. Let the Viewport Info to be reused in the MapBox implementation.
                return vi;
            }
        },

        // In theory we can have both Leaflet.js and MapBox in one app, so let's support both by having isLeaflet as parameter.
        restoreSavedViewport = function(defViewport, // used only if there's nothing to restore from Storage or #hash.
                                        isCenterZoom, // this is how the viewport restored from Storage will be SAVED to #hash. NOT USED FOR RESTORATION! We can autodetect how the data is already stored.
                                        storageKey, noHashline, isLeaflet) {
            /* Extra OPTIONS (in addition to standard OPTIONS of the setView()):
                storageKey: (string). Name of storage item to save current map position and restore it on refresh. Any non-string TRUE will use default storage item name, specified by defStorageKey variable.
                trackHashline: (boolean). If TRUE -- track current map position and zoom level (+ bearing & pitch in MapBox).
            */
            var vi, ts,
                hashCoords = noHashline ? 0 : location.hash; // get from the browser address line

            // checking localStorage first in either case, because for N seconds value in storage have higher priority. (Because #hash in the address line not refreshing on page refresh.)
            // Also there are possible situation when we don't want to use storage, but still using #hash.
            if (storageKey || (undefined === storageKey)) {
                try {
                    // AK 2021-05-14: we don't using any replacement for localStorage here. We trying to use localStorage, but doing nothing if it fails (eg on Brave browser).
                    if ((storageKey = localStorage.getItem(selectStorageKey(storageKey))) // if we successfully received data from localStorage (and nothing blocked our request)
                            && (storageKey = storageKey.split('|'))) { // split coordinates and timestamp
                        ts = parseInt(storageKey[1]); // timestamp. Must be integer.
                        storageKey = storageKey[0]; // coordinates
                    }

                }catch(err) {
                    // console.error("Can't read from localStorage."); // localStorage blocked by paranoiac browser, like Brave with default settings
                }
            }

            if ((!ts || (ts + storagePriorityMs < new Date().getTime())) // ts must be integer.
                    && hashCoords && ('#' === hashCoords[0])) {

                if (vi = getViewportInfo(hashCoords.slice(1), isLeaflet)) {
                    vi.restored = 'hash';
                }
            }else if (storageKey) {
                if (vi = getViewportInfo(storageKey, isLeaflet)) {
                    vi.restored = 'storage';

                    // restore hashline, if it's used. At least trigger event.
                    updateHash(vi.toString(undefined === isCenterZoom ? defIsCenterZoom : isCenterZoom), noHashline);
                }
            }

            return vi || defViewport;
        },

        latLngToStr = function(latLng, numClass) { // e.g. numClass = 'fw-semibold'. This will make bolder font for numbers only.
            var lat = latLng.lat || latLng[0],
                lng = latLng.lng || latLng[1],
                numClassStart = numClass ? '<span class="' + numClass + '">' : '',
                numClassEnd = numClass ? '</span>' : '';

            return numClassStart + Math.abs(lat.toFixed(3)) + numClassEnd + '°' + (lat > 0 ? 'N' : 'S') + ' / '
                 + numClassStart + Math.abs(lng.toFixed(3)) + numClassEnd + '°' + (lng > 0 ? 'E' : 'W');
        };


    if (isLeaflet) { // if we have Leaflet -- gracefully set up as Leaflet plugin.
        L.Map.include({

            // @public variable
            _viewRestored: undefined, // defined after 1st call of restoreViewport().
                                           // FALSE if viewport did not restored from storage or from hash (default position used).
                                           // ...or it's string value ('hash' or 'storage') if viewport has been restored.

            // @public functions
            isVisible: function() { // Side method. I want to have it too, for other stuff.
                return isVisible(this.getContainer());
            },

            getViewportInfo: function(needBounds, // if 1st argument has string type, we're retrieving parameters from the string, instead of map
                                    bounds) { // custom bounds can be used to specify something totally custom, eg straightBounds (without pitch and bearing for the MapBox).
                return getViewportInfo(this, needBounds, bounds);
            },

            // ATTN: parameters are DIFFER from MapBox version!
            // Returns the map instance.
            // defViewport can be either:
            //     Map Center: { lat, lng, zoom}
            //             OR { center: [lat, lng], zoom }
            //             OR array with [lat, lng `, zoom` ] (2 or 3 elements).
            //     Bounding rectangle: [[latNE, lngNE], [latSW, lngSW]], (e.g. [[24.5, -125], [49.38, -66.94]])
            //             OR object returned by L.latLngBounds([[lngNE, latNE], [lngSW, latSW]]).
            restoreViewport: function(defViewport, // this viewport used only if there's nothing to restore from Storage or #hash.
                                      options) {
                // Options are the same as in setView() with following additions:
                //    storageKey -- custom name of storage item to store current map position. Any TRUE but non-string value will use default storage item name, from `defStorageKey` variable.
                //    noHashline -- set to TRUE to not restore/track map position in the hash section of the browser address line.
                if (!options) {
                    options = { animate: 0 };
                }

                var map = this,

                    isCenterZoom = options.isCenterZoom, // no problem if not defined. Then defIsCenterZoom will be used in the private functions.
                    storageKey = options.storageKey,
                    noHashline = options.noHashline,

                    vi = restoreSavedViewport(undefined, // get stored info only
                                            isCenterZoom,
                                            storageKey,
                                            noHashline,
                                            1), // 1 = it's Leaflet. No default viewport, only restore from storage or #hash.

                    isRestored = vi && vi.restored || false; // TRUEISH if restored (string 'storage' OR 'hash'). Or boolean FALSE, if no viewportInfo. But not undefined, it's property for export.

                // hook few events while map._viewRestored is undefined, to avoid multiple hooking.
                if ((undefined === map._viewRestored) // hook events only ONCE.
                        && (!noHashline || storageKey)) {

                    var trackViewportChanges = function() {
                            // we checking whether map is currently VISIBLE inside... If map is NOT VISIBLE, we don't updating viewport position.
                            trackViewport(map, isCenterZoom, storageKey, noHashline);
                        };

                    map.on('moveend', trackViewportChanges); // AK: no need to hook zoomend. One 'moveend' perfectly serves to us.
                    // AK: I reproduced situations when map still continue moving (with animation), but page is closing.
                    window.addEventListener('beforeunload', trackViewportChanges); // ...again... position will be saved only if map is visible.

                    // TODO: remove event listener when the map control destroyed
                }

                map._viewRestored = isRestored; // MUTATION of map object.
                // Unfortunately we can't set central point immediately when restoring bounding rectangle.
                // fitBounds() take little bit longer time internally than regular setView().
                // So the app should either:
                //    * WAIT for the rendering of initial bounds after calling the fitBounds before any automatic moving to some position, OR
                //    * don't waste time to restore initial position with restoreViewport() in case if the viewport should be immediately switched to some other point.
                //
                if (vi) { // ...so, if the ViewPort is restored...
                    try {
                        if (vi.bounds) {
                            // invalid bounds may cause fatal exception, so let's try to set it. If it fails, we'll set default center/zoom.
                            // Example of impossible coordinates: DOMAIN/#50.994743117903404,4.343719482421876x50.994743117903404,4.343719482421876
                            // No need to try to parse erroneous bounds. Let's just set default if anything fails by any reason.
                            return map.fitBounds(vi.bounds, options); // animate options allowed
                        }

                        if (vi.center) { // only if there is no vi.bounds.
                            return map.setView(vi.center, vi.zoom || 0, options); // L.Map.prototype.setView.call().
                        }
                    }catch(e) {
                        // Suppress exception in case of reading bad value from the storage. Let's try again with provided bounds.
                    }

                    // Very unlikely we got here, because getViewportInfo() has basic validation, but just in case...
                    map._viewRestored = false; // failed to restore
                    if ('storage' === isRestored) {
                        localStorage.removeItem(selectStorageKey(storageKey)); // remove bad value from storage.
                    }
                }

                // Let's use default position if nothing restored from storage or #hashline.
                if (defViewport) {
                    try {
                        if (defViewport instanceof L.LatLngBounds
                                // Very basic validation of 2-point array. We don't want too much checks here.
                                // It's not critical. It's developer's responsibility to provide correct bounds.
                                || (2 === defViewport.length && Array.isArray(defViewport[1]))) {
                            return map.fitBounds(defViewport, options); // animate options allowed
                        }

                        var defCenter,
                            defZoom = 0;

                        if (defViewport.center) {
                            defCenter = defViewport.center;
                            if (defViewport.zoom) {
                                defZoom = defViewport.zoom;
                            }
                        // [lat, lng `, zoom` ] (2 or 3 elements).
                        }else if (('lat' in defViewport) && ('lng' in defViewport)) {
                            defCenter = [defViewport.lat, defViewport.lng];
                            if (defViewport.zoom) {
                                defZoom = defViewport.zoom;
                            }
                        // array with [lat, lng `, zoom` ] (2 or 3 elements).
                        }else if (2 <= defViewport.length) {
                            defCenter = defViewport.slice(0, 2); // [lat, lng]
                            if (3 === defViewport.length) {
                                defZoom = defViewport[2];
                            }
                        }

                        if (defCenter) {
                            map.setView(defCenter, defZoom, options); // animate options allowed
                        }

                    }catch(e) {
                        // ...Don't suppress exception in case if bounds provided as parameter.
                        console.error('Invalid default map bounds', defViewport);
                    }
                }

                return map; // always return instance. Even if bounds failed
            },

            latLngToStr: function(latLng, numClass) {
                return latLngToStr(latLng, numClass);
            }

        });

    }else { // *** MapBox ***
            // if there is no Leaflet (L-object), we consider that it's for the MapBox. Just add following GLOBAL functions...
            //   getViewportInfo() -- get current Viewport information.
            //       * use getViewportInfo().toString() to get the #hash line with coordinates.
            //   trackViewport()   -- hook 'moveend' and 'zoomend', save current position to localStorage
            //   restoreViewport() -- recover stored Viewport information from address line (hash) OR storage
            //   getStraightBounds() -- get visible viewport of the map (with getBounds()), but ignoring bearing and pitch.
            //   latLngToStr() -- human readable string with latitude + longitude.

        // alter existing static mapbox object. But scope can be 'window' too.
        var scope = mapboxgl;

        scope.getViewportInfo = getViewportInfo; // (map, needBounds, bounds)
        scope.trackViewport   = trackViewport;   // (map, isCenterZoom, storageKey, noHashline)
                                                 //       isCenterZoom -- select method how we track coordinates.
                                                 //                       FALSE = positioning by NExSW points. TRUE = positioning by central point + zoom level.
        // Get restored information. Returns viewportInfo, either center point + zoom OR ne/sw (bounds). Plus pitch and bearing in both cases.
        // Position can be applied on map with ApplyViewport.
        scope.restoreViewport = restoreSavedViewport; // (defViewport, isCenterZoom, storageKey, noHashline, isLeaflet). The last parameter is not used, should be always undefined or 0.

        // apply the viewportInfo (restored with restoreViewport function) into mapboxgl's map object.
        // Use only if viewport controlled by bounding rectangle! No need to use it if viewport controlled by central point + zoom.
        //
        // ALSO. Use applyViewport only when the map container's position are fully calculated. Otherwise, if it's display:none, coordinates can be not exactly the same when container become visible.
        // We don't checking here whether map are visible. We just applying position. Control the map visibility outside. (And do not apply when it's invisible.)
        // ...OR even better, initialize map only when container are visible.
        scope.applyViewport = function(map,
                                        vi, // can be either object (with .bounds or .center/.zoom) or string (that contains either bounds or central point+zoom)
                                        options) { // ATTN! No animation by default! Override option to have animation!

            if (!options) {
                options = { animate: 0 };
            }

            if ('string' === typeof vi) {
                vi = getViewportInfo(vi);
                // if (!vi) { console.error('Bad viewport info'); return; }
            }

            // $.extend(options, vi) without jQuery, without ESMA6's Object.assign().
            for (var key in vi) {
                options[key] = vi[key];
            }
            if (vi.bounds) { // By default MapBox restore only central point + zoom. Let's fit the viewport to bounding rectangle instead.
                map.fitBounds(vi.bounds, options); // Adjust animation 'speed' or overall 'duration' in options.

            }else if (vi.zoom) { // TODO: test + implement!
                // alternatively use flyTo for non-linear transitions.
                map.easeTo(options); // L.Map.prototype.setView.call(). Adjust animation 'speed' or overall 'duration' in options.
            }
        };
        scope.getStraightBounds = getStraightBounds;
        scope.latLngToStr = latLngToStr;
    }

})();