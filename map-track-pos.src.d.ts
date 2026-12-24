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
type LatLng = {
    lat: number;
    lng: number;
};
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
    getContainer(): {
        offsetWidth: number;
    };
    on(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown;
    off(event: 'moveend' | 'unload' | 'remove', listener: () => void): unknown;
    fitBounds(bounds: Corners, options: {
        animate: boolean;
    }): unknown;
}
interface LeafletMap extends BaseMap {
    getPitch?: never;
    getBounds(): LeafletBounds;
    setView(center: Point, zoom: number, options: {
        animate: boolean;
    }): unknown;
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
type LeafletNamespace = {
    Map: unknown;
} | {
    LeafletMap: unknown;
};
export declare function restoreMapViewport(defaultView: MapViewport, { mode, storageKey, syncHash }?: MapViewportOptions): MapViewport;
export declare function trackMapViewport(map: ViewportMap, { mode, storageKey, syncHash }?: MapViewportOptions): void;
export declare function installLeaflet(namespace: LeafletNamespace): void;
export declare function installMapbox(namespace: {
    LngLatBounds: unknown;
}): void;
export declare function bindViewport(map: ViewportMap, options?: ViewportOptions): () => void;
export {};
