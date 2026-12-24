import { build } from 'esbuild';

await build({
    entryPoints: ['scripts/browser.js'],
    outfile: 'map-track-pos.js',
    bundle: true,
    format: 'iife',
    target: 'es2017',
    minify: true,
    legalComments: 'inline'
});
