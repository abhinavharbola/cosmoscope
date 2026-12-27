# Cosmoscope

Explore the solar system in 3D, change the date, and follow a pulse of light from the Sun to the outer planets.

## Run locally

With Python 3, run this command from the project root.

```sh
python3 -m http.server 8000
```

Open [Cosmoscope](http://localhost:8000/) in a WebGL 2 browser. The repository includes the browser libraries and fonts. Opening the HTML file directly skips the HTTP server required by the modules.

## Try it

- **Explore Earth.** Press **3** to focus, drag to orbit and scroll or pinch to zoom. Open **View** to switch between exaggerated and true scale.
- **Watch an eclipse.** Choose a solar eclipse in **Jump**. The clock pauses at the event. Press **Space** to follow the shadow.
- **Measure light travel.** Select **Light pulse** to compare arrival times. Open **View** and choose **Copy link** to share the camera and clock settings.

Press **?** for shortcuts. Select the clock to switch between local time and UTC. **Now** returns to the live clock.

The default checkout generates surfaces locally and has no mission tracks. Optional maps and trajectories add detail. NASA dispatch loads separately when opened. The simulation works without those feeds.

[Development and deployment](docs/DEVELOPING.md) · [Data, accuracy and credits](docs/DATA.md) · [MIT license](LICENSE)
