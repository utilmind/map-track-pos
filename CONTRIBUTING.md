# Contributing to map-track-pos

## Set up a checkout

Use Node.js 24.15 or later. Run the following commands from the repository root.

```sh
npm ci
npm run build
```

The root package is private. The build writes the distributable package to `dist/` and generates `demo/index.html`. Edit the sources and rebuild. Leave generated files out of Git.

| Source | Output |
| --- | --- |
| [src/map-track-pos.ts](./src/map-track-pos.ts) | Public entry point and tracking API for `dist/map-track-pos.src.js` |
| [src/helpers.ts](./src/helpers.ts) | Shared viewport parsing, formatting, bounds calculations and storage |
| [src/leaflet.ts](./src/leaflet.ts) | Leaflet 1 and 2 registration and restoration |
| [src/leaflet-rotate.ts](./src/leaflet-rotate.ts) and [src/browser-rotate.ts](./src/browser-rotate.ts) | Optional rotation adapter in `dist/leaflet-rotate.js` and `dist/map-track-pos.leaflet-rotate.js` |
| [src/gl.ts](./src/gl.ts) | MapLibre and Mapbox helpers and classic Mapbox registration |
| [src/types.ts](./src/types.ts) | Shared, Leaflet and GL types emitted as `dist/types.d.ts` only |
| [src/browser.ts](./src/browser.ts) | Minified classic script `dist/map-track-pos.js` with global registration |
| [src/react.ts](./src/react.ts) | Optional hook `dist/react.js` and its declarations |
| [demo/index.template.html](./demo/index.template.html) | Local and hosted demo pages |

esbuild bundles the shared code and both integrations into each standalone entry point. Load either `map-track-pos.src.js` (ES module) or `map-track-pos.js` (classic script). TypeScript emits the declarations and the optional React hook separately.

`npm run test:rotate` builds the package and runs the classic and ES module rotation tests in Chromium with local Leaflet 1, Leaflet 2 and leaflet-rotate scripts. The npm package does not bundle leaflet-rotate.

## Run the demo

After building, serve the repository root over HTTP. With Python 3 installed, you can start a local server with this command.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

- [Local demo](http://127.0.0.1:8000/demo/) loads the current build from `../dist/map-track-pos.js`. Use this page to test plugin changes.
- [Hosted demo preview](http://127.0.0.1:8000/dist/demo/) loads the version in `package.json` from jsDelivr. If the CDN script fails or lacks `createGLHelpers`, the page loads the adjacent `map-track-pos.js`. A published version can mask local changes here.

Both demo pages load FormSaver Vanilla Full from jsDelivr. The build uses the exact version of `form-saver-vanilla` in `devDependencies`. Offline tests use the same browser script from npm. The library is excluded from the map-track-pos package.

The demo requests each engine’s JavaScript and CSS together on first use. In the browser’s Network panel, check that opening a direct link loads only the requested engine and revisiting a tab reuses its assets. MapLibre GL JS and Mapbox GL JS share an OpenStreetMap raster style and require WebGL. No access token is needed. The build pins the MapLibre stylesheet and module to the version tested in this checkout.

### Check the demo in a browser

1. Open the demo with no saved preferences. Check that Leaflet 2 opens first. Pan and switch to Leaflet 1, [MapLibre GL JS](http://127.0.0.1:8000/demo/?engine=maplibre) and Mapbox GL JS. Only the active tab should update the URL. The `engine` query parameter selects `leaflet2`, `leaflet`, `maplibre` or `mapbox`.
2. Compare the center and ground scale across tabs. Leaflet zoom 12 corresponds to zoom 11 in both GL engines. Check **Enable rotation** on a Leaflet tab, rotate and tilt the map, then switch between all four tabs to check that orientation is preserved.
3. Try **Center + zoom** and **Bounds**. Open the Kyiv link (its corners are in reverse order), copy the URL and check on a narrower screen that the saved area still fits.
4. Test with **Show #hash** on and off. Verify that only the active tab writes to `map-track-pos.demo.pos`. Open the demo without a hash on another engine and compare the restored view. Open a shared link immediately after a save and verify that the link takes priority.
5. Check the toolbar, logo and favicon at desktop and mobile widths. For the hosted preview, block the plugin request to jsDelivr and reload to exercise the fallback.

## Make a change

- Use strict TypeScript targeting ES2020. Prefer erasable types and keep the core independent of React.
- Share viewport logic between engines. Preserve the classic script and ES module entry points.
- Use four spaces, single quotes and braces for control flow. Write one statement per line without trailing semicolons. Prefer prefix updates such as `++i`.
- Add regression coverage for behavior changes. Update the [README](./README.md) and [changelog](./CHANGELOG.md) when the public API changes.

## Local tests

```sh
npm run check
npm run size
```

`npm run check` runs `npm run lint`, `npm run typecheck` and `npm test` in order. ESLint checks JavaScript and TypeScript, including type-aware rules for `src/` and React Hooks rules. Warnings fail the check. Use `npm run lint:fix` to apply automatic fixes and review the diff.

`npm test` rebuilds with type checking, runs the core tests and checks the package, both Leaflet versions in jsdom, React rendering and cleanup, and MapLibre. Check the live Mapbox integration in the demo.

### Demo regression tests

Run `npm run test:demo` to rebuild and test the generated demo in headless Chromium. The tests use local Leaflet and MapLibre libraries, intercept network requests and deliberately delay the first engine to exercise early tab switches. They also cover shared storage, exact bounds, hash precedence and lazy loading.

### MapLibre regression tests

Run `npm run test:maplibre` to rebuild and run just the MapLibre checks. They compile a TypeScript consumer against the generated declarations and parse links with the real MapLibre ES module. The WebGL tests run in headless Chromium using Playwright Core, local scripts and an empty style. They need no running server, CDN, tiles or access token.

Use an installed Chrome, set `CHROME_PATH` to a Chromium executable, or run `npx playwright-core install chromium`. The dedicated command requires a working browser with WebGL. If no browser is installed, the standard `npm test` and `npm run check` commands report the WebGL group as skipped and still run the type and module checks. An explicit invalid `CHROME_PATH` or a WebGL failure fails the run.

### Quick checks and build size

For a quicker iteration, `npm run typecheck` checks types without writing files. `node --test` runs the core tests against the existing build, so rebuild after editing TypeScript.

`npm run size` rebuilds and reports the classic script size. Compare against the previous build and investigate unexpected growth. Review targets are 8 KiB minified, 3.5 KiB gzip and 3 KiB Brotli. Actual transfer sizes depend on server settings.

## Release policy

Choose the version based on the changes since the last npm release. If several rows apply, use the largest version bump.

| Release | Example from `1.3.0` | When to use it |
| --- | --- | --- |
| Patch | `1.3.1` | Backward-compatible bug fixes, optimizations, TypeScript declaration fixes or corrections to documentation that could lead users to configure or use the package incorrectly. |
| Minor | `1.4.0` | New features that preserve compatibility with existing applications. |
| Major | `2.0.0` | Breaking changes to the public API, types or documented behavior. |

Keep the current version when changes are limited to the demo, tests or editorial updates to the documentation. You can [deploy the demo](#deploy-the-demo) independently. Record noteworthy changes under `Unreleased` in the [changelog](./CHANGELOG.md) until the next npm release.

## Release a package

1. Check the version in `package.json`, the lockfile and the source banner. Move the unreleased changes into a dated changelog entry. Remove preview instructions from the README, update CDN URLs and link to the release tag on GitHub for `CONTRIBUTING.md`, which is excluded from the package. Check that demo links point to deployed tabs.
2. Run `npm run pack:release`. This runs the tests and packs `dist/` into `map-track-pos-<version>.tgz` at the repository root.
3. Inspect the archive. It should contain `package/map-track-pos.js` at the package root, the ES modules, declarations, package manifest, README, changelog and license. Keep the demo out of the archive.
4. Install the archive in a separate application and check the imports. Run a dry run against the same archive.

Run these examples from the checkout, replacing `1.3.0` with the release version.

```sh
tar -tzf map-track-pos-1.3.0.tgz
npm publish ./map-track-pos-1.3.0.tgz --dry-run --access public
```

In the consuming application, run `npm install /path/to/map-track-pos-1.3.0.tgz`.

When releasing, publish the verified archive by removing `--dry-run` from the command above. Confirm the published version and test the CDN URL. Files in `dist/` appear at the package root, so the CDN path ends in `/map-track-pos.js` without `/dist/`.

## Deploy the demo

Only `map-track-pos.utilmind.com` loads Google Tag Manager. Local previews and copies on other hosts skip analytics. The npm library contains no analytics code.

Run `npm run build` and upload the **contents** of `dist/demo/` to the document root. Upload the assets first and replace `index.html` last. No path edits are needed.

The build versions local assets using `package.json` and adds content hashes to the URLs for `demo.css` and `demo.js`. This lets the demo change between npm releases. Verify that the public page loads the intended CDN version and that the local fallback and favicon are accessible.
