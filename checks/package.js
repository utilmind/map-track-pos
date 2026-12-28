import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'

const root = new URL('../dist/', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

test('the release package exposes the classic script at the CDN root', () => {
    assert.equal(pkg.name, 'map-track-pos')
    assert.ok(!pkg.private)
    assert.equal(pkg.jsdelivr, './map-track-pos.js')
    assert.equal(pkg.unpkg, pkg.jsdelivr)
    assert.ok(pkg.files.includes('map-track-pos.js'))
    assert.ok(readFileSync(new URL(pkg.jsdelivr, root)).length > 0)
})

test('the classic API matches the standalone ES module and accepts extensions', async () => {
    const source = readFileSync(new URL(pkg.exports['.'].import, root))
    const api = await import('data:text/javascript;base64,' + source.toString('base64'))
    const { window } = new JSDOM('', { runScripts: 'outside-only' })
    try {
        window.eval(readFileSync(new URL(pkg.jsdelivr, root), 'utf8'))
        assert.deepEqual(Object.keys(window.MapTrackPos).sort(), Object.keys(api).sort())
        window.MapTrackPos.customView = () => '50,30,12z'
        assert.equal(window.MapTrackPos.customView(), '50,30,12z')
        const helpers = window.MapTrackPos.createGLHelpers({})
        const first = helpers.getViewportInfo('50,30,12z')
        const second = helpers.getViewportInfo('40,20,8z')
        assert.equal(first.toString, second.toString)
        assert.equal(first.toString(), '50,30,12z')
        assert.equal(second.toString(), '40,20,8z')
    } finally {
        window.close()
    }
})

test('the release package exports the ES modules and their declarations', async () => {
    assert.ok(pkg.files.includes('map-track-pos.leaflet-rotate.js'))
    for (const file of ['types.d.ts', 'leaflet.d.ts', 'gl.d.ts']) {
        assert.ok(pkg.files.includes(file))
        assert.ok(readFileSync(new URL(file, root)).length > 0)
    }
    for (const [entry, exported] of [
        ['.', 'bindViewport'],
        ['./react', 'useMapTrackPos'],
        ['./leaflet-rotate', 'installLeafletRotate']
    ]) {
        const paths = pkg.exports[entry]
        assert.ok(pkg.files.includes(paths.import.slice(2)))
        assert.ok(pkg.files.includes(paths.types.slice(2)))
        const module = await import(new URL(paths.import, root))
        assert.equal(typeof module[exported], 'function')
        assert.ok(readFileSync(new URL(paths.types, root)).length > 0)
    }
})

test('both demo pages serve the same SVG favicon', () => {
    const icon = readFileSync(new URL('../demo/favicon.svg', root))
    for (const path of ['../demo/index.html', 'demo/index.html']) {
        const page = new URL(path, root)
        const html = readFileSync(page, 'utf8')
        const href = html.match(/<link rel="icon"[^>]*href="([^"]+)"/)?.[1]
        assert.equal(href, 'favicon.svg')
        assert.deepEqual(readFileSync(new URL(href, page)), icon)
    }
})

test('both demo builds pair the four tabs with their panels and load the tested MapLibre version', () => {
    const { devDependencies } = JSON.parse(readFileSync(new URL('../package.json', root)))
    for (const path of ['../demo/index.html', 'demo/index.html']) {
        const { document } = new JSDOM(readFileSync(new URL(path, root), 'utf8')).window
        const tabs = [...document.querySelectorAll('[role=tab]')]
        const panels = [...document.querySelectorAll('[role=tabpanel]')]
        assert.deepEqual(tabs.map(tab => tab.id), ['leaflet2', 'leaflet', 'maplibre', 'mapbox'])
        assert.equal(panels.length, tabs.length)
        tabs.forEach((tab, index) => {
            assert.equal(tab.getAttribute('aria-controls'), panels[index].id)
            assert.equal(panels[index].getAttribute('aria-labelledby'), tab.id)
            assert.equal(panels[index].hidden, index !== 0)
        })
        assert.equal(document.querySelectorAll('link[rel=stylesheet]').length, 1)
        assert.equal(document.querySelector('link[rel=stylesheet]').id, 'demo-css')
        const scripts = [...document.querySelectorAll('script[src]:not([defer])')]
        assert.deepEqual(scripts.map(script => script.src), [
            'https://cdn.jsdelivr.net/npm/jquery@' + devDependencies.jquery + '/dist/jquery.slim.min.js',
            'https://cdn.jsdelivr.net/npm/form-saver-jquery@' + devDependencies['form-saver-jquery'] + '/form-saver.js'
        ])
        for (const tab of tabs) {
            assert.match(tab.dataset.src, /^https:\/\/.+\/dist\/.+\.m?js$/)
        }
        const moduleUrl = document.getElementById('maplibre').dataset.src
        assert.ok(moduleUrl.includes('/maplibre-gl@' + devDependencies['maplibre-gl'] + '/dist/'))
        const rotation = document.getElementById('rotate')
        assert.ok(rotation.dataset.plugin.includes('/leaflet-rotate@' + devDependencies['leaflet-rotate'] + '/dist/'))
        const adapter = new URL(rotation.dataset.adapter, new URL(path, root))
        assert.deepEqual(readFileSync(adapter), readFileSync(new URL('leaflet-rotate.js', root)))
    }
})

test('only the official demo domain loads Google Tag Manager', () => {
    // jsdom runs inline scripts without fetching external resources.
    const html = readFileSync(new URL('demo/index.html', root), 'utf8')
    for (const url of ['http://map-track-pos/demo/', 'https://example.org/', 'https://map-track-pos.utilmind.com/']) {
        const { window } = new JSDOM(html, { url, runScripts: 'dangerously' })
        const tags = window.document.head.querySelectorAll('script[src*="googletagmanager.com"]')
        if (url === 'https://map-track-pos.utilmind.com/') {
            assert.equal(tags.length, 1)
            assert.equal(tags[0].src, 'https://www.googletagmanager.com/gtm.js?id=GTM-PDS273RW')
            assert.equal(window.dataLayer[0][0], 'js')
        } else {
            assert.equal(tags.length, 0)
            assert.equal(window.dataLayer, undefined)
        }
        window.close()
    }
})

test('the demo selects the saved tab and shared view before map scripts run', () => {
    const html = readFileSync(new URL('demo/index.html', root), 'utf8')
    const jquery = readFileSync(new URL('../node_modules/jquery/dist/jquery.slim.min.js', root), 'utf8')
    const plugin = readFileSync(new URL('../node_modules/form-saver-jquery/form-saver.js', root), 'utf8')
    for (const [suffix, engine, showHash, format] of [
        ['', 'maplibre', false, 'bounds'],
        ['?engine=leaflet', 'leaflet', false, 'bounds'],
        ['?engine=mapbox#44,22,9z', 'mapbox', true, 'center'],
        ['?engine=unknown', 'leaflet2', false, 'bounds']
    ]) {
        const { window } = new JSDOM(html, {
            url: 'https://example.org/' + suffix,
            runScripts: 'outside-only'
        })
        const { document, localStorage } = window
        localStorage.setItem('map-track-pos.demo.settings', JSON.stringify({
            engine: 'maplibre', showHash: 0, format: 'bounds'
        }))
        localStorage.setItem('map-track-pos.demo.pos', '50,30x49,29|123')
        window.eval(jquery)
        window.eval(plugin)
        window.eval(document.querySelector('main script:not([src])').textContent)
        assert.equal(document.querySelector('[aria-selected=true]').id, engine)
        assert.equal(document.querySelector('[role=tabpanel]:not([hidden])').id, engine + '-map')
        assert.equal(document.querySelector('#show-hash').checked, showHash)
        assert.equal(document.querySelector('[name=format]:checked').value, format)
        window.close()
    }
})

test('only the hosted demo uses pinned jsDelivr with a local fallback', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', root), 'utf8'))
    const suffix = '?v=' + encodeURIComponent(version)
    for (const [path, script] of [
        ['../demo/index.html', '../dist/map-track-pos.js'],
        ['demo/index.html', 'map-track-pos.js']
    ]) {
        const page = new URL(path, root)
        const html = readFileSync(page, 'utf8')
        assert.ok(html.includes('href="demo.css' + suffix + '&amp;h='))
        assert.ok(html.includes('src="demo.js' + suffix + '&amp;h='))
        assert.ok(!html.includes('{{'))
        if (path === 'demo/index.html') {
            assert.ok(html.includes(`src="https://cdn.jsdelivr.net/npm/map-track-pos@${version}/map-track-pos.js"`))
            assert.ok(html.includes(`data-fallback="${script}${suffix}"`))
        } else {
            assert.ok(html.includes(`src="${script}${suffix}"`))
            assert.ok(!html.includes('data-fallback') && !html.includes('/npm/map-track-pos@'))
        }
        assert.deepEqual(readFileSync(new URL(script, page)), readFileSync(new URL(pkg.jsdelivr, root)))
    }
})
