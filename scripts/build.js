import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'
import ts from 'typescript'

const config = ts.getParsedCommandLineOfConfigFile('tsconfig.json', {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) {
        throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    }
})
const program = ts.createProgram(config.fileNames, { ...config.options, noEmit: false })

function checkDiagnostics(diagnostics) {
    if (diagnostics.length === 0) {
        return
    }
    throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: ts.sys.getCurrentDirectory,
        getCanonicalFileName: file => file,
        getNewLine: () => '\n'
    }))
}

// TypeScript emits the declarations and optional React hook. esbuild bundles both core entry points.
checkDiagnostics(config.errors)
await mkdir('dist', { recursive: true })
const declarations = ['map-track-pos.src.d.ts', 'types.d.ts', 'leaflet.d.ts', 'gl.d.ts', 'leaflet-rotate.d.ts']
const result = program.emit(undefined, (file, contents) => {
    const output = file.replace(/map-track-pos\.d\.ts$/, 'map-track-pos.src.d.ts')
    const name = basename(output)
    if (name === 'react.js' || name === 'react.d.ts' || declarations.includes(name)) {
        ts.sys.writeFile(output, contents)
    }
})
checkDiagnostics(result.diagnostics)

// Keep the license at the top even when esbuild places imported modules first.
const banner = (await readFile('src/map-track-pos.ts', 'utf8')).match(/^\/\*!.*?\*\//)?.[0]
if (!banner) {
    throw new Error('Missing license banner in src/map-track-pos.ts')
}

for (const [entry, outfile, format] of [
    ['src/map-track-pos.ts', 'dist/map-track-pos.src.js', 'esm'],
    ['src/browser.ts', 'dist/map-track-pos.js', 'iife'],
    ['src/leaflet-rotate.ts', 'dist/leaflet-rotate.js', 'esm'],
    ['src/browser-rotate.ts', 'dist/map-track-pos.leaflet-rotate.js', 'iife']
]) {
    await build({
        entryPoints: [entry],
        outfile,
        bundle: true,
        format,
        target: 'es2020',
        minify: format === 'iife',
        banner: { js: banner },
        legalComments: 'none'
    })
}

// The checkout resolves files through dist/. npm and CDNs serve dist/ as the root.
const manifest = JSON.parse(await readFile('package.json', 'utf8'), (key, value) => {
    if (typeof value === 'string' && value.startsWith('./dist/')) {
        return './' + value.slice('./dist/'.length)
    }
    return value
})
delete manifest.private
delete manifest.scripts
const maplibreVersion = manifest.devDependencies['maplibre-gl']
const rotateVersion = manifest.devDependencies['leaflet-rotate']
delete manifest.devDependencies
manifest.files = [
    'map-track-pos.js',
    'map-track-pos.src.js',
    'leaflet-rotate.js',
    'map-track-pos.leaflet-rotate.js',
    ...declarations,
    'react.js',
    'react.d.ts',
    'CHANGELOG.md'
]

for (const file of ['LICENSE', 'README.md', 'CHANGELOG.md']) {
    await copyFile(file, 'dist/' + file)
}
await writeFile('dist/package.json', JSON.stringify(manifest, null, 2) + '\n')

// Build the pinned Vanilla Full entry locally until the npm package is available.
await build({
    entryPoints: ['node_modules/form-saver-workspace/vanilla/src/full-browser.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'FormSaver',
    target: 'es2020',
    minify: true,
    outfile: 'dist/demo/form-saver.js'
})

// Keep the local demo URL and provide a flat directory for static hosting.
const template = await readFile('demo/index.template.html', 'utf8')
const initial = await readFile('demo/initial.js', 'utf8')

// Demo changes can ship between npm releases.
async function assetHash(file) {
    return createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 10)
}

const formSaverHash = await assetHash('dist/demo/form-saver.js')
const demoHash = await assetHash('demo/demo.js')
const cssHash = await assetHash('demo/demo.css')
const adapterHash = await assetHash('dist/leaflet-rotate.js')

function demoPage(hosted = false) {
    const version = encodeURIComponent(manifest.version)
    const local = 'map-track-pos.js?v=' + version
    return template
        .replace('{{initial}}', () => initial)
        .replaceAll('{{version}}', version)
        .replace('{{maplibreVersion}}', maplibreVersion)
        .replace('{{rotateVersion}}', rotateVersion)
        .replace('{{formSaverPath}}', (hosted ? './' : '../dist/demo/') + 'form-saver.js?h=' + formSaverHash)
        .replace('{{adapterPath}}', (hosted ? './' : '../dist/') + 'leaflet-rotate.js?v=' + version + '&amp;h=' + adapterHash)
        .replace('{{demoHash}}', demoHash)
        .replace('{{cssHash}}', cssHash)
        .replace('{{scriptPath}}', hosted
            ? `https://cdn.jsdelivr.net/npm/${manifest.name}@${version}/map-track-pos.js`
            : '../dist/' + local)
        .replace('{{fallback}}', hosted ? ` data-fallback="${local}"` : '')
}

await writeFile('demo/index.html', demoPage())
await mkdir('dist/demo', { recursive: true })
for (const file of ['demo.css', 'demo.js', 'favicon.svg', 'preview.png']) {
    await copyFile('demo/' + file, 'dist/demo/' + file)
}
await copyFile('dist/map-track-pos.js', 'dist/demo/map-track-pos.js')
await copyFile('dist/leaflet-rotate.js', 'dist/demo/leaflet-rotate.js')
await writeFile('dist/demo/index.html', demoPage(true))
