import { installLeafletRotate } from './leaflet-rotate.js'
import type { LeafletNamespace } from './types.js'

declare const window: {
    MapTrackPos: { installLeafletRotate: typeof installLeafletRotate }
    L?: LeafletNamespace
}

window.MapTrackPos.installLeafletRotate = installLeafletRotate
if (window.L) {
    installLeafletRotate(window.L)
}
