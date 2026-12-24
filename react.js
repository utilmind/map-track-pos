'use client';

import { useEffect } from 'react';
import { bindViewport } from './map-track-pos.src.js';

export function useMapTrackPos(map, options = {}) {
    const { storageKey, isCenterZoom, noHashline, restore } = options;
    useEffect(() => {
        if (!map) {
            return;
        }
        return bindViewport(map, { storageKey, isCenterZoom, noHashline, restore });
    }, [map, storageKey, isCenterZoom, noHashline, restore]);
}
