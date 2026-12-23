# Cosmos

A solar system you can scrub through time, from 1801 to 2198. Fly to any planet or major moon, run the clock at up to a decade per second or backwards, watch an eclipse happen, or send a pulse of light out from the Sun and see how long it takes to arrive.

Positions are computed in your browser from an ephemeris and facts come from NASA. There is no build step and no backend.

## Contents

1. [Features](#features)
2. [Requirements](#requirements)
3. [Quick start](#quick-start)
4. [What is not included and what you need to do](#what-is-not-included-and-what-you-need-to-do)
5. [Step by step: real surface textures](#step-by-step-real-surface-textures)
6. [Step by step: spacecraft and small bodies](#step-by-step-spacecraft-and-small-bodies)
7. [Step by step: NASA live feeds and API key](#step-by-step-nasa-live-feeds-and-api-key)
8. [Step by step: publish on GitHub Pages](#step-by-step-publish-on-github-pages)
9. [Step by step: Cloudflare Worker for the NASA key](#step-by-step-cloudflare-worker-for-the-nasa-key)
10. [Tests](#tests)
11. [Updating libraries](#updating-libraries)
12. [Controls](#controls)
13. [Troubleshooting](#troubleshooting)
14. [Project layout](#project-layout)
15. [Credits](#credits)
16. [License](#license)

## Features

- Planets, the Moon and the Galilean moons placed by the astronomy-engine ephemeris, with IAU rotation poles and prime meridians so surfaces face the right way.
- Solar and lunar eclipses with a real shadow, plus an almanac for the sky on any date: moon phase, next eclipses, quarters and seasons.
- A light pulse that crosses the system at 299,792.458 km/s of simulated time, with a ruler showing when it reaches each planet.
- Spacecraft, comets and asteroids from NASA/JPL Horizons trajectories, baked into a static file. The committed file is empty until you bake it.
- NASA and USGS surface maps, with larger maps loaded only for the body you are looking at. No images are committed, so every body is procedural until you fetch them.
- Guided tours of the planets, the moons and two total eclipses, in the Jump menu.
- Shareable links that carry the focused body, date, time scale and camera angle.
- A dispatch panel with NASA's Astronomy Picture of the Day, near-Earth objects and solar flares.

## Requirements

- Node.js 22 or newer and npm, for tests and the data tools.
- Python 3 or any static file server, to view the site locally.
- A modern browser with WebGL.
- Internet access only for the NASA feeds, and for the one-time data downloads described below.

## Quick start

    git clone https://github.com/abhinavharbola/cosmoscope.git
    cd cosmoscope
    npm install
    npm run vendor
    python3 -m http.server 8000

Open http://localhost:8000. ES modules do not load from `file://`, so opening `index.html` directly will not work.

`npm run vendor` copies Three.js and astronomy-engine from `node_modules/` into `vendor/`, which is what the page actually loads. It is only needed if `vendor/` is missing or you changed a library version. The fonts are in `src/fonts/`.

The app works at this point. Bodies use generated surfaces, the dispatch panel works with NASA's shared `DEMO_KEY` (heavily rate limited), and no spacecraft appear.

## What is not included and what you need to do

| Item | State in this repository | What you do |
| --- | --- | --- |
| Real surface textures | None committed. `textures/manifest.json` is empty. | Run `npm run textures:fetch` for Earth and Moon. Mars, Mercury, Venus and Pluto need manual downloads. See below. |
| Spacecraft, comets, asteroids | `data/missions.json` is an empty catalog. | Run `npm run missions:fetch`. See below. |
| NASA API key | Not set. The panel uses `DEMO_KEY`. | Get a free key, or deploy the Worker. See below. |
| Hosting | None. | Enable GitHub Pages with the Actions source. See below. |
| Checksums for downloads | None pinned in `tools/texture-sources.json`. | Pin a `sha256` per Earth and Moon source before enabling texture fetching in CI. |
| Browser test run | Not run in the environment that produced this version. | Run `npm run test:browser` once on your machine before deploying. |

Everything else is complete. You can skip any row you do not need.

## Step by step: real surface textures

Jupiter, Saturn, Uranus, Neptune and the Sun always stay procedural. Earth, Moon, Mars, Mercury, Venus and Pluto can use NASA or USGS maps.

### Earth and Moon (automatic)

1. Install the image converter. It is not in `package.json` because it is a large native package:

        npm install --no-save sharp

2. Download and convert:

        npm run textures:fetch -- --only Earth,Moon

   The tool downloads the full resolution originals into `out/originals/`, resizes them to 2k (2048 x 1024) JPEG maps under `textures/<Body>/2k/`, and writes `textures/manifest.json` from whatever is on disk. The Moon download is large, so allow time and disk space.
3. Check the result:

        npm run textures:check -- Earth,Moon

4. Start the server and open Earth. The info plate says whether the surface is a real map or generated.
5. Commit `textures/` so the deployed site includes it. `out/` is git-ignored.

Useful options: `--tier 2k,4k,8k` adds larger maps (a Texture detail item then appears in the View menu), `--force` re-downloads, and `--manifest` rebuilds the manifest from disk without converting anything.

### Mars, Mercury, Venus, Pluto (manual)

These sources have no direct download URL in `tools/texture-sources.json`.

1. Run `npm run textures:fetch -- --only Mars`. The tool prints the product name it needs, for example the Viking MDIM 2.1 colorized mosaic for Mars. The full list of sources is in [docs/DATA.md](docs/DATA.md).
2. Find that product on the USGS Astrogeology or NASA site and download it. It must be a 2:1 equirectangular image.
3. Save it as `out/originals/<Body>_<slot>.tif` (`.jpg` and `.png` also work). The slot is `map` for the colour image, or `bump` for elevation. Example: `out/originals/Mars_map.tif`.
4. Run `npm run textures:fetch -- --only Mars` again to convert it, then `npm run textures:check -- Mars`.
5. If the surface looks rotated against the prime meridian, change `centerLon` for that body in `tools/texture-sources.json` and run `npm run textures:fetch -- --manifest`.

### Pinning checksums (needed only for CI)

The deploy workflow passes `--require-sha`, so every Earth and Moon source needs a `sha256` field. After a successful local download:

    sha256sum out/originals/*

Copy each hash into the matching source in `tools/texture-sources.json` as `"sha256": "<hash>"`. Each source is checked against its own hash. A `fallbacks` entry is either a URL or `{ "url": "...", "sha256": "..." }`. With `--require-sha` the tool fails before downloading anything if a slot has no pinned source, and ignores unpinned sources and cached files that do not match a pin.

## Step by step: spacecraft and small bodies

The app never calls JPL. You bake the trajectories once and commit the result.

1. Make sure you have network access to `ssd.jpl.nasa.gov`.
2. Run:

        npm run missions:fetch

   This requests every object in `tools/missions-sources.json` (Voyager 1 and 2, New Horizons, Parker Solar Probe, Halley, 67P, Hale-Bopp, Ceres, Vesta, Eros, Bennu, Apophis), thins the samples, and writes `data/missions.json`. It pauses between requests, so expect several minutes.
3. Read the output. For each object it prints the Horizons target name it matched. Check that each name is the object you meant. A wrong command or date window fails loudly with Horizons' own message.
4. Rebake one object with `npm run missions:fetch -- --only Voyager1,Halley`. Other options: `--dry` runs without writing, `--max-kb 1000` sets the size cap (the default), `--config` and `--out` change paths.
5. Commit `data/missions.json`. Missions appear in the body index, the View menu has a toggle, and the Voyager 1 moment in the Jump menu appears once Voyager 1 is in the catalog.

To add an object, append an entry to `tools/missions-sources.json` with its Horizons `command`, a `from` and `to` window inside the target's ephemeris coverage, `stepMinutes`, `tolAU`, `maxSamples` and a `trailDays`, then rebake with `--only`.

Parker Solar Probe is baked through 2027-12-31. Rebake with a later `to` date when you want to extend it.

## Step by step: NASA live feeds and API key

The dispatch panel calls api.nasa.gov. You have two options.

### Option A: your own key in the browser (simplest)

1. Request a free key at https://api.nasa.gov.
2. Open the app, open NASA dispatch, paste the key and save. It is stored in your browser's localStorage and sent in the query string, which is how api.nasa.gov expects it.

Anyone who opens the page uses their own key, or `DEMO_KEY`.

### Option B: a proxy that keeps the key off the client

Follow the Cloudflare Worker steps below. The key then lives only as a Worker secret and the key field is hidden.

## Step by step: publish on GitHub Pages

1. Create a GitHub repository and push this folder to the `main` branch. Commit `vendor/` and `package-lock.json`.
2. In the repository, open Settings, then Pages, and set Source to GitHub Actions.
3. Push to `main`, or run the workflow by hand under Actions, then Deploy to GitHub Pages, then Run workflow.
4. The workflow runs the unit tests, UI tests and browser tests. It publishes only if all pass.
5. The site appears at `https://<your-user>.github.io/<repository>/`.

Optional repository variables (Settings, Secrets and variables, Actions, Variables tab):

| Variable | Value | Effect |
| --- | --- | --- |
| `NASA_PROXY_URL` | Your Worker URL, https only | Writes the proxy into the published page and removes direct NASA access from its Content Security Policy |
| `FETCH_TEXTURES` | `true` | Downloads and converts Earth and Moon 2k maps during deploy. Requires pinned `sha256` values. |
| `BAKE_MISSIONS` | `true` | Runs `npm run missions:fetch` during deploy |

If you leave `FETCH_TEXTURES` and `BAKE_MISSIONS` unset, the site ships exactly what you committed under `textures/` and `data/`. That is the more predictable choice.

If you change the inline import map in `index.html`, update the sha256 in its Content Security Policy. `npm test` fails when they disagree but does not print the new value. Compute it with:

    node -e "const h=require('fs').readFileSync('index.html','utf8');const m=h.match(/<script type=\"importmap\">([\s\S]*?)<\/script>/)[1];console.log(require('crypto').createHash('sha256').update(m).digest('base64'))"

Put the output after `'sha256-` in the `script-src` directive.

## Step by step: Cloudflare Worker for the NASA key

1. Get a NASA API key at https://api.nasa.gov.
2. Create a free Cloudflare account and install Wrangler through npm: `npm install --no-save wrangler`.
3. Edit `deploy/wrangler.toml` and set `ALLOW_ORIGIN` to your site origin, for example `https://you.github.io`. Use a comma separated list for several origins. Do not include a path.
4. Log in and deploy:

        cd deploy
        npx wrangler login
        npx wrangler deploy

5. Store the key as a secret:

        npx wrangler secret put NASA_API_KEY

6. Wrangler prints the Worker URL. Set it as the repository variable `NASA_PROXY_URL` and redeploy the site. For local use you can instead put the URL in the `nasa-proxy` meta tag in `index.html`.
7. Test it: open the dispatch panel on the deployed site. It should load without asking for a key.

The Worker accepts only your origins, forwards only the three feed paths with valid dates, and limits date ranges. The Origin check stops browsers only, since other clients can send any Origin. The `[[ratelimits]]` block in `wrangler.toml` adds 60 requests per minute per address. If Wrangler rejects that block, check the current Cloudflare rate limiting documentation for your Wrangler version, or delete the block to run without rate limiting.

## Tests

    npm test                 unit tests
    npm run test:ui          interface tests with a simulated DOM
    npx playwright install chromium
    npm run test:browser     real browser smoke tests, about seven minutes with software WebGL

`npm test` also fails if `vendor/` differs from the installed packages, so run `npm run vendor` after any dependency change. Browser tests write screenshots to `test-results/screens/`; look at them, because pixel checks are coarse. See [docs/DEVELOPING.md](docs/DEVELOPING.md) for what each suite covers.

## Updating libraries

1. Edit the version range in `package.json` (`three` is limited to 0.170 through 0.179).
2. Run `npm install` then `npm run vendor`.
3. Run `npm test`, then commit `vendor/` and `package-lock.json`.

## Controls

Click a body or its label to fly to it. Drag to orbit and scroll to zoom. Press `?` for keyboard shortcuts. The Jump menu holds the date picker, guided tours and notable moments. The View menu holds the size, trail, label, mission and texture options, and an About dialog with credits. The `N` key or the Now button returns to the present at real time.

The URL updates as you explore. Copy it to share the same body, moment, speed and framing. Planet sizes are exaggerated by default so they are visible, and the interface says so. Orbits and positions are always true. Eclipse shadows are meaningful only at true scale, which the eclipse moments switch on for you.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Blank page or "Cosmos failed to start" | You opened `index.html` from disk, or `vendor/` is missing. Serve over HTTP and run `npm run vendor`. |
| `npm test` says `vendor/` is stale | Run `npm run vendor` and commit the result. |
| Every body looks generated | No textures fetched. Run `npm run textures:fetch -- --only Earth,Moon`. |
| Repeated 404 for texture files in the console | The manifest names files that are not on disk. Run `npm run textures:fetch -- --manifest` to rebuild it from disk. |
| Surface rotated against the prime meridian | Adjust `centerLon` in `tools/texture-sources.json`, then `--manifest`. |
| `missions:fetch` fails for one object | Read the Horizons message printed under it, fix `command`, `from` or `to`, and rerun with `--only <id>`. Other objects are kept. |
| `missions:fetch` says the catalog is over the size cap | Raise `tolAU`, lower `maxSamples` or shorten the window for the largest objects, or pass a larger `--max-kb`. Nothing is written until it fits. |
| Dispatch panel shows rate limit errors | `DEMO_KEY` is shared. Add your own key or deploy the Worker. |
| Browser tests fail with a missing Chromium | Run `npx playwright install chromium`, or set `PW_CHROMIUM` to a Chromium binary. |
| Deploy workflow fails at the texture step | `--require-sha` needs a `sha256` on every Earth and Moon source. Pin them or unset `FETCH_TEXTURES`. |

## Project layout

    index.html         page, import map and Content Security Policy
    src/               application modules and fonts
    vendor/            Three.js and astronomy-engine, copied by npm run vendor
    data/              missions.json, the baked trajectory catalog
    textures/          manifest.json and fetched maps
    tools/             texture and mission fetch tools, proxy injection, vendor copy
    deploy/            Cloudflare Worker and wrangler.toml
    test/              unit, UI and browser tests
    docs/              DATA.md (sources and limits) and DEVELOPING.md (modules and CI)
    .github/workflows/ smoke tests and Pages deploy

## Credits

Positions by [astronomy-engine](https://github.com/cosinekitty/astronomy). Planetary facts from the [NASA NSSDC Planetary Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/). Trajectories from [NASA/JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). Maps from NASA and USGS. Rendered with [Three.js](https://threejs.org). Full credits are in the app under View, About and credits, and in [docs/DATA.md](docs/DATA.md).

## License

MIT, see [LICENSE](LICENSE). Bundled fonts and libraries keep their own licenses.


