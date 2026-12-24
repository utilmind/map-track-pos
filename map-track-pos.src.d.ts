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

interface BaseMap {
    getCenter(): { lat: number; lng: number };

    getZoom(): number;

    getBounds(): unknown;

    getContainer(): { offsetWidth: number };

    on(event: 'moveend', listener: () => void): unknown;

    off(event: 'moveend', listener: () => void): unknown;

    fitBounds: (...args: never[]) => unknown;
}

export type ViewportMap = BaseMap & (
    { setView: (...args: never[]) => unknown } |
    { getPitch(): number; getBearing(): number; jumpTo: (...args: never[]) => unknown }
);

/** Bind one map and return a cleanup function. Call on the client. */
export function bindViewport(map: ViewportMap, options?: ViewportOptions): () => void;

export function installLeaflet(namespace: { Map: unknown } | { LeafletMap: unknown }): void;

export function installMapbox(namespace: { LngLatBounds: unknown }): void;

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

export function restoreMapViewport(defaultView: MapViewport, options?: MapViewportOptions): MapViewport;

export function trackMapViewport(map: ViewportMap, options?: MapViewportOptions): void;
