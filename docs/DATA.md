# Data and accuracy

## What the scene shows

[The NASA planetary fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/) supply the planet values. The project records the 18 March 2025 summary and additional body data in `test/fixtures/nssdc.json`.

[Astronomy Engine](https://github.com/cosinekitty/astronomy) computes planets, Earth's Moon and Jupiter's four Galilean moons locally. Phobos, Deimos, Titan and Triton use illustrative circular orbits. The almanac follows the clock's selected zone.

- The clock wraps between 1801 and 2198. Simulated time advances by elapsed foreground time. **Now** follows the wall clock, including after a background tab resumes.
- Exaggerated mode increases body sizes and moon spacing. Readings always use physical coordinates. Planet paths are sampled and the moon rings are guides. Lighting, stars and generated surfaces are illustrative. Generated Earth has fictional geography.
- Solar eclipse moments frame the Moon's shadow at true scale. The Moon faces Earth without longitudinal libration. Historical captions explain events that lack a landing site, observer or spacecraft model.
- Light pulse starts at the Sun. Arrivals use simulated distances and elapsed light travel time. Reversing through an earlier pulse time or wrapping the clock stops the pulse.

## Surface maps

After `npm ci`, use these commands for an optional local map build.

```sh
npm run textures:fetch -- --only Earth,Moon --tier 2k,4k
npm run textures:check -- Earth,Moon
```

The source list is `tools/texture-sources.json`. Downloads use `out/downloads/`. Keep manual originals in `out/originals/`, named by body and slot, for example `Mars_map.tif`. TIFF, JPEG and PNG are supported. Manual originals take precedence. The force flag can bypass a manual input for a fresh download but never replaces it.

Provide 2:1 equirectangular images. Widths are 2048, 4096 and 8192 pixels. Smaller sources skip larger tiers. A version 2 manifest lists each body's tiers with paths relative to `textures/`. Every mapped body needs a 2k color map. Bump, roughness, lights, clouds and cloud masks are optional. Higher tiers load for the selected body. Rebuild the manifest from existing JPEG files with `npm run textures:fetch -- --manifest`.

The supplied five Earth and Moon URLs have no verified checksums. For automated downloads, verify each source independently and record its SHA-256 digest as `sha256` on the corresponding source. Strict mode rejects unpinned inputs. Review orientation, relief and product terms before publishing.

| Body | Source |
| --- | --- |
| Earth | [NASA Earth Observatory](https://visibleearth.nasa.gov/), Blue Marble, Black Marble 2012 and cloud composite |
| Moon | [NASA/GSFC/Arizona State University](https://svs.gsfc.nasa.gov/4720/), LROC WAC mosaic and LOLA elevation |
| Mars | NASA/JPL/USGS Viking MDIM 2.1 and MGS MOLA |
| Mercury | NASA/JHUAPL/Carnegie Institution of Washington/USGS MESSENGER MDIS |
| Venus | NASA/JPL/USGS Magellan C3-MDIR, synthetic radar color |
| Pluto | NASA/JHUAPL/SwRI New Horizons LORRI and MVIC, limited far-side coverage |

The last four bodies require manual originals. See the source list for individual slots and central longitudes.

## Mission tracks

```sh
npm run missions:fetch -- --only Voyager1,NewHorizons --dry
npm run missions:fetch -- --only Voyager1,NewHorizons
REQUIRED_MISSIONS=Voyager1,NewHorizons npm run site
```

Omit `--only` to request all entries in `tools/missions-sources.json`. The dry run contacts [NASA/JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) and validates results without writing. A successful run replaces `data/missions.json` atomically. Selected updates preserve other configured tracks and their retrieval dates. Limits are 4,000 samples per object and 1,000 KiB per catalog.

Version 1 stores heliocentric ecliptic J2000 positions in AU and velocities in AU/day. The browser interpolates samples with cubic Hermite curves. The recorded sample error excludes differences between the planetary model and Horizons. Treat close approach distances as estimates. Outside a track's dates, the app hides the marker and trail and offers a jump to the first sample.

Trajectory credit goes to Giorgini et al. (1996), JPL's On-Line Solar System Data Service, BAAS 28(3), 1158.

## Dispatch and licenses

[APOD, NeoWs and DONKI](https://api.nasa.gov/) follow real dates independently of the simulation. Reopening the panel checks the one-hour cache and feed dates. Failed requests can display dated cached results for up to two days. Direct mode stores a user-entered key in browser storage.

Three.js and Astronomy Engine use the MIT license. IBM Plex Sans, IBM Plex Mono and Instrument Serif use the SIL Open Font License 1.1. License texts accompany the distributed libraries and fonts.
