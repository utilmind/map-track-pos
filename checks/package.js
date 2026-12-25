import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../dist/', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

test('the release package exposes the classic script at the CDN root', () => {
    assert.equal(pkg.name, 'map-track-pos');
    assert.ok(!pkg.private);
    assert.equal(pkg.jsdelivr, './map-track-pos.js');
    assert.equal(pkg.unpkg, pkg.jsdelivr);
    assert.ok(pkg.files.includes('map-track-pos.js'));
    assert.ok(readFileSync(new URL(pkg.jsdelivr, root)).length > 0);
});

test('the release package exports both ES modules and their declarations', async () => {
    for (const [entry, exported] of [['.', 'bindViewport'], ['./react', 'useMapTrackPos']]) {
        const paths = pkg.exports[entry];
        const module = await import(new URL(paths.import, root));
        assert.equal(typeof module[exported], 'function');
        assert.ok(readFileSync(new URL(paths.types, root)).length > 0);
    }
});

test('both demo pages version only local scripts and CSS and resolve the correct bundle', () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', root), 'utf8'));
    const suffix = '?v=' + encodeURIComponent(version);
    for (const [path, script] of [
        ['../demo/index.html', '../dist/map-track-pos.js'],
        ['demo/index.html', 'map-track-pos.js']
    ]) {
        const page = new URL(path, root);
        const html = readFileSync(page, 'utf8');
        const assets = Array.from(html.matchAll(/(?:src|href)="([^"]+\?v=[^"]+)"/g), match => match[1]);
        assert.deepEqual(assets.sort(), [script, 'demo.js', 'demo.css'].map(file => file + suffix).sort());
        assert.deepEqual(readFileSync(new URL(script, page)), readFileSync(new URL(pkg.jsdelivr, root)));
    }
});
