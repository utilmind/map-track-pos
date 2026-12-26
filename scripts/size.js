import { readFileSync } from 'node:fs'
import { brotliCompressSync, gzipSync } from 'node:zlib'

function report(label, buffer) {
    const bytes = buffer.length
    console.log(label.padEnd(12), bytes, 'bytes', '(' + (bytes / 1024).toFixed(2) + ' KiB)')
}

for (const file of ['dist/map-track-pos.js', 'dist/map-track-pos.leaflet-rotate.js']) {
    const script = readFileSync(file)
    console.log(file)
    report('Minified', script)
    report('Gzip (9)', gzipSync(script, { level: 9 }))
    report('Brotli', brotliCompressSync(script))
}
