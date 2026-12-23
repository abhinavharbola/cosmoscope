# Data, textures and missions

How the numbers and pictures in Cosmos are sourced, and how to rebuild them.

## Data and provenance

- Positions: astronomy-engine, computed locally for 1801 to 2198. The clock wraps outside that range.
- Pole directions: IAU rotation poles, so axial tilt azimuth and Saturn's ring plane are oriented correctly. Earth's axis and prime meridian come from the true equator and equinox of date rotated into the J2000 frame the scene uses, so both the pole (up to 1.1 degrees of precession at the ends of the date range) and apparent sidereal time are followed. Other bodies use the IAU prime meridian angle (W0 and rate), so a supplied texture lines up with the real surface; periodic nutation terms are omitted.
- Planet facts: NASA NSSDC Planetary Fact Sheet, version of 18 March 2025. Mass, gravity, escape velocity, distance from Sun, inclination, eccentricity, obliquity, temperature, density, moons and rings were checked against that table. Mean radius, rotation period, Sun values, Saturn ring edges and pole directions were checked against the individual NSSDC fact sheets on 30 and 31 Oct 2026, and are pinned by `npm test` (fixture in `test/fixtures/nssdc.json`).
- Almanac block: moon phase, illumination, next solar and lunar eclipse, next lunar quarter and next solstice or equinox, all computed locally. Eclipse searches are correct in both time directions.
- NASA dispatch: APOD, NeoWs and DONKI through api.nasa.gov. DEMO_KEY is rate limited, so paste a free key into the panel. The feeds load the first time the panel is opened, not at page load. Responses are cached for one hour in localStorage.
- Missions and small bodies: spacecraft, comets and asteroids from pre-baked NASA/JPL Horizons trajectories in `data/missions.json` (see Missions and small bodies). The app never calls Horizons.
- Sky: a procedural Milky Way tilted to the galactic plane and random stars. Not a catalog.
- Surfaces: Earth and Moon download automatically with `npm run textures:fetch`. Mars, Mercury, Venus and Pluto have no download URL in `tools/texture-sources.json` and need a manual download (see Real textures). The committed `textures/manifest.json` is empty because no images are committed. Everything else, and any body whose maps are missing, is generated procedurally and is not a photograph. The info plate states which one is shown.

## Real textures

Six bodies have NASA or USGS sources wired up in `tools/texture-sources.json`: Earth, Moon, Mars, Mercury, Venus and Pluto. Jupiter, Saturn, Uranus, Neptune and the Sun stay procedural.

    npm install --no-save sharp
    npm run textures:fetch

The tool downloads the full resolution originals into `out/originals/`, resizes them to 2k (2048 x 1024) JPEG maps under `textures/<Body>/2k/`, and writes `textures/manifest.json` from whatever is on disk. Run it again with `--tier 2k,4k,8k` to add larger maps, `--only Earth,Moon` to limit bodies, `--force` to re-download, and `--manifest` to rebuild the manifest from disk without converting anything. Tiers larger than the source are skipped, never upscaled.

Sources with no download URL in `tools/texture-sources.json` (Mars, Mercury, Venus, Pluto) must be saved by hand as `out/originals/<Body>_<slot>.tif`, `.jpg` or `.png`. The product name to look for is printed when one is missing. Originals must be 2:1 equirectangular.

Detail on demand: the 2k maps load at startup. When 4k or 8k maps exist, a Texture detail item appears in the View menu. The chosen detail is loaded only for the focused body and released when focus moves away, because one 8k map costs roughly 170 MB of GPU memory with mipmaps and a body can use several maps at once. A tier change reloads only the slots whose file differs.

Manifest format, written by the tool and also accepted by hand:

    {
      "version": 2,
      "bodies": {
        "Earth": {
          "credit": "NASA Earth Observatory",
          "license": "Public domain",
          "url": "https://visibleearth.nasa.gov/",
          "centerLon": 0,
          "tiers": {
            "2k": { "map": "Earth/2k/map.jpg", "lights": "Earth/2k/lights.jpg", "cloudMask": "Earth/2k/cloudMask.jpg" },
            "4k": { "map": "Earth/4k/map.jpg" }
          }
        }
      }
    }

Slots: `map`, `bump`, `rough`, `lights`, `clouds`, `cloudMask`. `cloudMask` is a grayscale image used as cloud opacity, for sources such as the NASA cloud composite that have no alpha channel. A slot missing at the requested tier falls back to the nearest smaller tier. Only the map slot may fall back to a larger tier, so a body with no 2k map still loads, while optional slots such as bump never pull a larger file at startup. A slot that fails to load is retried on the next focus change, so a missing file can produce repeated 404s. `centerLon` is the east longitude at the image center, and `bumpScale` tunes relief strength. The old flat format (`"Mars": { "map": "mars.jpg" }`) still loads and is read as the 2k tier. Paths must be relative and are rejected if they contain `..`. A body without a loadable `map` stays procedural.

The longitude convention is the part most likely to need adjusting. USGS lists the Venus Magellan C3-MDIR and Mercury MESSENGER MDIS global mosaics on a -180 to 180 east domain, so `centerLon` is 0 for them. NASA Photojournal Mercury and Venus images such as PIA17386 are centred on 180, so use `centerLon: 180` for those instead. USGS lists the Pluto system products on a 0 to 360 east domain, so Pluto is set to 180. The Moon and Mars values are unconfirmed. If a surface looks rotated against the prime meridian, set `centerLon` in `tools/texture-sources.json`, rerun with `--manifest`, and compare against a known feature, for example Sputnik Planitia at the centre of Pluto.

## Missions and small bodies

The app draws spacecraft, comets and asteroids from `data/missions.json`, a static file of sampled trajectories from the NASA/JPL Horizons system. Nothing is fetched from JPL at runtime. The file is built offline by `tools/fetch-missions.mjs` and the app interpolates between its samples.

The committed `data/missions.json` is an empty catalog until you bake it, so the missions feature is invisible until then. Bake it once with network access to ssd.jpl.nasa.gov:

    npm run missions:fetch

The object list, Horizons target commands, date windows and sampling limits are in `tools/missions-sources.json`. Parker Solar Probe is baked through 2027-12-31 and Apophis through 2036 with a tight tolerance. The baker warns when an object's window ends within a year, and each object records its own `retrieved` time, which the plate shows. The shipped list is Voyager 1, Voyager 2, New Horizons, Parker Solar Probe, comets 1P/Halley, 67P/Churyumov-Gerasimenko and C/1995 O1 (Hale-Bopp), and asteroids Ceres, Vesta, Eros, Bennu and Apophis. Options: `--only Voyager1,Halley` rebakes just those objects and keeps the rest of the existing file, `--dry` runs everything without writing, `--max-kb 1000` sets the size cap (the default), `--out` and `--config` change the paths. A failed object does not stop the others. The tool prints the Horizons target name it matched for each object, so check that the name is the one you meant.

How the file is built. For each object the tool requests heliocentric ecliptic J2000 state vectors (position in AU, velocity in AU/day) at the dense `stepMinutes` in chunks of 4000 rows, rounds them (position to 1e-6 AU, velocity to 1e-9 AU/day), then thins them. Thinning keeps only the samples needed so that cubic Hermite interpolation between kept samples stays within `tolAU` of every dense sample. If an object still has more than `maxSamples` kept samples, the tolerance is loosened until it fits, and the final worst deviation is stored as `errorAU` and shown on the info plate under More data. Flybys keep dense samples and long quiet stretches keep few.

Density and size caps. Each object has a `maxSamples` ceiling (at most 4000 in any case, enforced again when the page parses the file), and the tool refuses to write a catalog over the `--max-kb` cap. At about 77 bytes per kept sample, the shipped limits come to roughly 600 to 650 KB in total. Raise `tolAU` or shorten a window before raising a cap.

Runtime. `src/missions.js` validates the file (bad ids, unordered times, non-finite numbers and wrong lengths are dropped), interpolates position and velocity with the same Hermite formula the tool uses, and draws each object as a marker, a label and a path. The path is brightest at the simulated date, fades behind it and has a dim extension ahead. The fade length is `trailDays` (about one orbit) for small bodies, with the rest of the path left as a faint trace, and the whole stored path for spacecraft. Outside an object's data window its marker and label are hidden and the plate and index say so. The View menu gets a Missions and small bodies toggle when a catalog is loaded, stored in the hash as `m=0`. Focusing an object works from the index, its label, a click on its marker, or a link such as `#f=Voyager1`. A link that names an object is applied once the catalog has loaded.

Licensing and citation. Horizons output is a NASA/JPL product. The file carries its source and the standard citation (Giorgini, J.D. et al. 1996, JPL's On-Line Solar System Data Service, Bulletin of the American Astronomical Society 28(3), 1158), and the plate shows both next to the retrieval date. Confirm the current JPL terms of use at https://ssd.jpl.nasa.gov/ before redistributing a baked file.

Things the tool assumes about Horizons that this repository's tests cannot confirm, because they run offline against a stand-in that imitates the reply format with astronomy-engine data: the query parameters in `buildQuery`, the `$$SOE` and `$$EOE` CSV layout, the target commands in `tools/missions-sources.json` (SPK-style `DES=` forms for asteroids, and `DES=...;CAP`, the closest-apparition form JPL documents for comets with several records; which apparition it returns is Horizons' choice, so check the target name the baker prints), and the date windows. The windows must lie inside each target's ephemeris coverage. A wrong command, window or format fails loudly with the Horizons text, never silently.

## Credits

- Spacecraft, comet and asteroid trajectories: NASA/JPL Horizons On-Line Ephemeris System, https://ssd.jpl.nasa.gov/horizons/ (Giorgini et al. 1996).

All maps are NASA or USGS products, which are generally public domain. Confirm the license on each product page before redistributing.

- Earth: NASA Earth Observatory, Blue Marble Next Generation, Black Marble 2012 and the cloud composite (https://visibleearth.nasa.gov/).
- Moon: NASA/GSFC/Arizona State University LRO LROC WAC color mosaic and LOLA elevation (https://svs.gsfc.nasa.gov/4720/).
- Mars: NASA/JPL/USGS Viking MDIM 2.1 color mosaic and MGS MOLA elevation.
- Mercury: NASA/JHUAPL/Carnegie Institution of Washington/USGS MESSENGER MDIS global mosaic.
- Venus: NASA/JPL/USGS Magellan C3-MDIR synthetic color mosaic. This is a radar view of the surface, not what the cloud-covered planet looks like.
- Pluto: NASA/JHUAPL/SwRI New Horizons LORRI and MVIC global mosaic. Coverage of the far hemisphere is low resolution.

The credit, license and link for the focused body are also shown on its info plate.

Type is self-hosted from `src/fonts/`: IBM Plex Sans and IBM Plex Mono (IBM Corp.) and Instrument Serif (The Instrument Serif Project Authors), all under the SIL Open Font License 1.1. The license texts sit beside the font files.

## Scale

Orbits and positions are always true. Planet sizes and the Moon's orbit radius are exaggerated by default, because true-scale planets are sub-pixel at any zoom that shows their orbits. The Size toggle switches to true scale, and the interface always states which mode is active.

## Light pulse

The pulse expands from the Sun at 299,792.458 km/s of simulated time. Sending it sets the time scale to 1 s = 5 min if the current scale would make it invisible or instant. The ruler shows elapsed light time, with the axis range growing as the pulse travels.

## Known limits

- Orbit trails are one sampled period and rebuild after 25 simulated years of drift.
- The Moon orbit ring is drawn in the Moon's instantaneous orbital plane, so it carries the 5 degree inclination, but it is a circle at an exaggerated radius, not the true ellipse.
- Bodies without real maps use procedural surfaces. Before textures are fetched, that includes Earth's continents, which are not real geography.
- Texture orientation is confirmed only from product metadata for Venus and Mercury, inferred for Pluto and unconfirmed for the Moon and Mars. Relief strength has not been tuned against the real surface. See the note on `centerLon` above.
- The Moon's prime meridian is always aimed at the Earth, so it shows no libration in longitude. Eclipse shading covers the surface and the cloud layer, but not the Earth atmosphere glow.
- Orbit and mission paths are stored as 32-bit floats, so they can be off by hundreds of kilometres at Neptune distance and thousands beyond. The path of the focused spacecraft fades out once the camera is closer than roughly 1e-4 of the craft's distance from the Sun, because the stored precision no longer holds up there.
- Planet lighting is the Sun at full strength with a softened distance falloff that follows the focused body, not true inverse square. Saturn's rings are lit and cast the planet's shadow.
- Only Saturn's rings are drawn.
- Planets come from astronomy-engine, which agrees with JPL only to about one arcminute (roughly 43,000 km at 1 AU), while missions come from Horizons. Distances between a craft and a planet are therefore approximate at that level: the Apophis flyby of 2029 (about 32,000 km) and the New Horizons Pluto encounter cannot be shown to scale, and the plate says so when a craft is within about 870,000 km of Earth.
- Missions and small bodies are markers with paths, not models, and comets have no tail. Positions are interpolated from stored samples, so they carry the `errorAU` shown on the plate and nothing is shown outside an object's data window. The baker reads the JDTDB epoch Horizons returns for each row and converts it to UT with the astronomy-engine TT minus UT difference, so the roughly 70 second TDB offset is applied. This has not been checked against the live service. The stored `errorAU` adds the worst case rounding of positions (about 1e-6 AU) to the interpolation error. The spacecraft and comets are limited to the windows in `tools/missions-sources.json`, not the full 1801 to 2198 range.
- Phobos, Deimos, Titan and Triton follow circular orbits in the parent's equatorial plane with a real period but an arbitrary starting phase and reference axis (0 or 180 degrees, not measured values). Their positions are illustrative on every date, not just far from the year 2000, and Triton's inclined retrograde orbit is only roughly represented. Their plates say Illustrative circular orbit. Only the Moon and the four Galilean moons use the ephemeris.
- Uranus's moons and Pluto's Charon are not drawn.
- Moon plates show real eccentricity and inclination, but bodies marked Illustrative circular orbit on their plate ignore both. Axial tilt is shown for the Sun and planets and for the Moon. Phobos, Deimos, Titan and Triton hide eccentricity and inclination because their circular model ignores them. Eclipse shading handles annular geometry: beyond the umbra tip the centre of the shadow is only partly dark.
- If the browser drops the WebGL context, rendering pauses and resumes when the browser restores it.
- Eclipse shadows are physically meaningful only at true scale. The eclipse Moments switch to true scale and restore the previous size mode when focus moves on.
- Spin of fast rotators at high time scales is cosmetic and blends back to the true angle when the time scale drops.


