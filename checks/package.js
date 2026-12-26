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

test('the release package exports both ES modules and their declarations', async () => {
    for (const [entry, exported] of [['.', 'bindViewport'], ['./react', 'useMapTrackPos']]) {
        const paths = pkg.exports[entry]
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
        const css = document.getElementById('css-maplibre')
        assert.ok(css.href.includes('/maplibre-gl@' + devDependencies['maplibre-gl'] + '/dist/'))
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
