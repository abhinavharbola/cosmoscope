# Development

Use Node.js 24.15 or later in the 24.x line, npm and Python 3. The app serves native ES modules. No bundler or build server runs in production.

```sh
npm ci
npm start
```

Open [localhost:8000](http://localhost:8000/). To update a runtime dependency, change its pinned version, update the lockfile, run `npm run vendor` and commit the matching files in `vendor/`. Fonts and their licenses are in `src/fonts/`.

## Code map

| Area | Responsibility |
| --- | --- |
| `main.js`, `navigation.js` | Wire the UI, run frames and apply focus, clock, tour and URL changes. |
| `sim.js`, `timeutil.js`, `hashsync.js` | Track live and simulated time, pause hidden sessions and restore share links after catalog loading. |
| `ephemeris.js`, `positions.js` | Compute physical coordinates and derive display coordinates. Use physical coordinates for readings. |
| `world.js`, `camera.js`, `labels.js`, `surfaces.js` | Coordinate the Three.js scene, frame targets, place labels and manage texture ownership. |
| `nasa.js`, `dispatch.js` | Fetch, cache and display three independent feeds. |

Paths in this table are relative to `src/`.

## Verify

```sh
npx playwright install --with-deps chromium
npm run check
```

The combined check runs Node tests, jsdom UI tests, site assembly, a smoke test against the assembled site and Chromium tests. Run each separately with `npm test`, `npm run test:ui`, `npm run site`, `npm run test:site` and `npm run test:browser`. The site test needs a fresh assembly.

Chromium uses software WebGL. Set `PW_CHROMIUM` to a compatible local executable to override the installed browser. Browser tests store screenshots and failure traces in `test-results/`. Test fixtures substitute for network providers. Verify live data separately when releasing new datasets.

## Release

Run `npm run site` to rebuild `_site/`. Only that directory is deployed. The Pages workflow tests each build before upload. Set the repository's Pages source to GitHub Actions. Pull requests run the smoke workflow.

| Optional environment variable | Effect |
| --- | --- |
| `REQUIRED_MAPS=Earth,Moon` | Require a valid 2k base map for every listed body. |
| `REQUIRED_MISSIONS=Voyager1,NewHorizons` | Require valid tracks covering their featured dates. |
| `FETCH_TEXTURES=true` | Pages fetches Earth and Moon with strict checksum verification. Pin all five source files first. |
| `BAKE_MISSIONS=true` | Pages requests every configured trajectory and checks completeness. |
| `NASA_PROXY_URL` | Set the HTTPS Worker origin for the assembled site. |

Locally, the two fetch flags enable coverage checks during assembly. Run the [data preparation commands](DATA.md) first. Empty catalogs are allowed in a procedural build.

## Optional NASA Worker

Direct mode works with NASA's shared demo key or a key entered in the panel. For a shared deployment, set `ALLOW_ORIGIN` in `deploy/wrangler.toml` to the exact frontend origin. Add `http://localhost:8000` to the comma-separated list for local preview. Configure the rate limiter for your Cloudflare account. From `deploy/`, use an authenticated Wrangler installation to set the `NASA_API_KEY` secret and deploy the Worker.

```sh
wrangler secret put NASA_API_KEY
wrangler deploy
```

From the project root, substitute the deployed origin below. Assembly updates both the proxy setting and the browser connection policy.

```sh
NASA_PROXY_URL=https://your-worker.example npm run site
npm run test:site
python3 -m http.server 8000 --directory _site
```

Open **NASA dispatch** to check live responses. The key input is hidden in proxy mode. The automated site test checks both connection modes with local responses.
