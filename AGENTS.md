## Git workflow

- Start each change on a separate branch from the latest `origin/master`. Never commit or push directly to `master`.
- Merge into `master` only through a GitHub pull request using **Squash and merge**. Each PR must produce one commit on `master`. Never use a merge commit, rebase merge or direct fast-forward to integrate a branch.
- After the PR is merged, update local `master` from `origin/master`. Verify that the source branch has no unmerged changes, then delete it locally and on GitHub.

## Code Style and Readability

- Use four spaces and single quotes in TypeScript and JavaScript. Write one statement per line and omit trailing semicolons. Wrap long expressions for readability. Keep required separators in `for` headers and avoid ambiguous line breaks that could join statements.
- Prefer prefix updates such as `++i`. Use commas in single-line type literals and no delimiters between members on separate lines.
- Leave one blank line between adjacent functions and methods, and between a function and a neighboring type, interface or other top-level declaration. Keep documentation comments attached to the declaration they describe.
- Match the style and readability of the surrounding code. Do not compress code to minimize line count.
- Always use braces for `if`, `else`, `for`, `for...of`, `while`, and `do`, including single-statement bodies.
- Prefer explicit, readable control flow over dense one-line expressions and conditional object spreads.
- Separate distinct logical phases with blank lines.
- Write concise English comments for non-obvious decisions, especially coordinate order, URL and storage precedence, and event cleanup.
- Prefer direct optional properties over conditional object-spread plumbing unless property presence itself has semantic meaning.
- When the same non-trivial condition or derived value is needed more than once, compute it once in a clearly named constant and reuse it instead of repeating the expression.
- Reuse shared helpers and types when the same transformation appears more than once.
- Before finishing a non-trivial code change, review the final diff for readability, scope creep, duplicated logic, stale diagnostics, and temporary implementation artifacts.

## Build and compatibility

- Edit the TypeScript sources in `src/`. Keep strict type checking and target ES2020. Keep `types.ts` type-only. Avoid enums, decorators and other constructs that add runtime code.
- Bundle the shared helpers and integrations into both standalone core files. Keep the optional React hook separate.
- Share the viewport logic across Leaflet, MapLibre GL JS and Mapbox GL JS. Keep the core free of runtime dependencies, keep React optional and preserve both native ES module imports and classic script usage.
- Run `npm run build` to generate the distributable package in `dist/`. Never edit, format or commit generated files. Keep the repository root private.
- Use `npm run pack:release` to run the test suite and package `dist/`. Verify that the archive contains `package/map-track-pos.js` at the package root to preserve CDN URLs.
- Keep the public APIs, README examples and changelog in sync.

## Local checks

- Run `npm run check` after code changes. It runs ESLint with zero warnings, type-checks, rebuilds and runs the classic script, ES module, React, MapLibre and demo tests. Use `npm run lint:fix` for automatic fixes and review the diff.
- Run `npm run size` after changing the core or the build. Compare with the previous build and investigate unexpected growth. Aim for at most 8 KiB minified, 3.5 KiB gzip and 3 KiB Brotli. These are review targets, not hard limits. Preserve source readability and correctness.
