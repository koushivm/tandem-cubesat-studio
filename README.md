# Tandem CubeSat Studio

[![Verify Tandem](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/verify.yml/badge.svg)](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/verify.yml)
[![Scripting clients](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/clients.yml/badge.svg)](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/clients.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-73dcbc)](LICENSE)

**Design a CubeSat mission, fly a docking approach and analyze orbital access in one offline workspace.**

Kestrel, a simulated 8U carrier, releases two 2U satellites called Aster and Nova. Fly them to opposite viewpoints in low Earth orbit, collect simultaneous observations and bring each back to its own port. Rehearse a jammed latch, recover a drifting spacecraft or work out how much data will reach Earth before the flight ends. Tandem runs offline, in a browser or from a command line.

[**Download Tandem.html**](https://github.com/koushivm/tandem-cubesat-studio/raw/refs/heads/main/Tandem.html) · [Project guide](docs/projects.md) · [Python and MATLAB](docs/automation.md) · [Mission exercises](docs/operations.md) · [Model](docs/model.md) · [Experiments](docs/experiments.md) · [Research guide](docs/research.md) · [Contribute](CONTRIBUTING.md)

![Tandem CubeSat Studio showing the project library and docking mission](docs/projects.png)

Choose **New project** to build a study or open an example to explore it. The sidebar groups twelve tools under Mission, Operations and Analysis. Each project keeps a flight plan, a comparison plan, a training setup, an orbital scenario, a fleet configuration and your notes together. **Save project** stores a copy in your current browser. Use **Download project** to back it up and **Open file** to move it to another computer.

## Fly the docking example

![Accelerated docking replay with Earth passing from daylight to night below both ports](docs/orbital-docking.gif)

In **CubeSat docking**, press **Replay docking** to open the [flight deck](docs/flight-deck.png) at the return. Watch the ground move beneath Aster and Nova as the formation enters eclipse. The preview above is sped up. In the app you can slow either approach to quarter speed.

## Build an orbital scenario

Open **Indian Ocean survey** from the examples or choose **Scenario** in the sidebar to explore a six-hour study. Change the orbits, ground sites and observation constraints. Select a pass to inspect its sky track, range, Doppler shift and link margin. Use the globe for the orbital geometry or the [map](docs/ground-tracks.png) for surface tracks.

![Tandem showing Kestrel over Chennai, the ground track, sky plot and access lanes](docs/scenario.png)

**Try a custom calculation.** In **Scenario → Python & MATLAB**, download an editable script. Run it locally and open the JSON it produces to plot one-way delay. The script contains all the samples it needs. The browser runs offline.

**Control the browser from code.** Download the source, open a terminal in the project folder and run `node connect.js`. Open the private local URL it prints. In a second terminal in that folder, run Python, then paste the following.

```python
from tandem import Tandem
t = Tandem(input("Session URL: "))
t.select("Kestrel", "Chennai")
r = t.analyze()
print(r["pair"]["covered_s"])
t.channel("One way delay", "ms", [v["range_km"] / 299.792458 for v in r["samples"]])
t.publish()
```

In MATLAB, set the current folder to the project and run these commands with the same session URL.

```matlab
t = TandemClient(input('Session URL: ', 's'));
t.select('Kestrel', 'Chennai');
r = t.analyze();
disp(r.pair.covered_s)
t.channel('One way delay', 'ms', [r.samples.range_km] ./ 299.792458);
t.publish();
```

The demo gives **450.023 seconds of access** for Kestrel and Chennai. See [the automation guide](docs/automation.md) for the object model, private parameter sweeps, docking commands, report fields, assumptions and independent checks. [Download the example scenario](docs/indian-ocean.json) to reproduce the inputs.

## Try docking in one minute

1. Open [Tandem.html](Tandem.html), click **Download raw file** in the GitHub file toolbar and open the downloaded HTML in a modern browser. It works offline. You can also clone this repository and open `index.html`.
2. Select **CubeSat docking → Open project**. The flight deck opens 20 seconds into the survey. Drag the formation to rotate. Click restart to see deployment, then play at 25×. The top timeline follows Aster and the lower one follows Nova.
3. Choose **Missions → Guided challenges → Free the collar → Start**. Look at Nova's open port. Choose **Command**, select **Nova** and **Reset faults and release hold** at second **710**. Press **Apply and replay**, then play the last five seconds. The indicator changes to **2/2** when both ports lock.
4. Leave the challenge. Select the original **Stereo survey**, open **Docking trainer**, choose **Lateral drift** and press **Start**. Switch between **Port alignment** and **Exterior view**. Try **Assisted** to control the closing speed yourself.
5. Choose **Stereo survey → Stress test → Calibration sweep**. Run 100 trials per setting, select the 7 mm row and filter to **Misses only**. Replay trial 85. Its failure has a different cause.

The app runs entirely on your machine. No API keys, accounts, build step or external assets are needed. Use **Download project** to keep the complete setup or the smaller download icon beside **Missions** for just the active flight plan.

## Run a study

**Can a relay get the last image home sooner?** Open **Fleet → Compare** on the default flight. Select **Map** to see the ground tracks, or follow one satellite through each contact. Use **Targets** to check when a specific image was collected and delivered. **Ledger** shows how much data remains on board.

![Accelerated playback of a six-satellite coastal campaign on the interactive globe](docs/fleet-replay.gif)

In the six-hour [Coastal watch](docs/coastal-watch.json) experiment, direct links and relays both deliver 12 images. Allowing a relay moves the final delivery from 13,090 to 12,640 seconds. Disable every receiver and all 90 MB stay in orbit. Try your own coordinates and exchange the experiment with **Save fleet** and **Open fleet**. A fleet file includes its starting mission.

**Can you rescue a flight without changing the hardware?** In **Recovery**, select **Jammed collar**, try a reset on Nova at 710 seconds and press **Simulate**. Scrub the two flights together, then use **Run pairs** to see whether the improvement persists on new seeds. The sandbox leaves your original flight alone until you choose **Use on flight deck**.

**How do you know the numbers make sense?** Open **Research notebook** under **Analysis** in the sidebar. Inspect the largest residuals, compare two gravity models and download the records behind the plots. An aborted mission can pass every applicable arithmetic check.

[Globe](docs/fleet.png) · [Global map](docs/world-map.png) · [Matched replays](docs/recovery.png) · [Numerical checks](docs/notebook.png) · [Equations and worked examples](docs/research.md)

## Watch both ports latch

In **Stereo survey**, press **Replay docking**. The camera returns to the formation and starts at T+09:49 at 5× speed. Aster attaches to port A at T+10:50 and stays visible as Nova closes on port B at T+11:45. Green retaining jaws appear only when the simulator accepts a capture. The final frame shows both satellites attached to the outside of Kestrel. Drag to inspect the connection or select **Top view**.

![Aster and Nova attached at opposite ends of Kestrel with both ports locked](docs/docked.png)

The spacecraft are enlarged to make the mating surfaces visible. Use the numeric range and speed for measurements. For a missed latch, try **Biased camera** and inspect T+11:45. Nova remains separate while Aster stays attached.

## Direct a replay

| Control | Effect |
| --- | --- |
| Port A / Port B | Replay the last 12 seconds before the selected vehicle's final capture check. The clip includes a second after that check when available. A disabled button means the vehicle never reached the check. |
| Earth | Choose the horizon height, lighting, clouds, stars and instrument overlays. The default follows the flight clock, including fractional seconds between telemetry samples. |
| Flyaround / Side view | Sweep past the assembly or inspect both collars from the side. Drag to take manual control. |
| Expand | Fill the window while keeping the flight controls. Press Escape to leave. |
| Clean view | Hide the instrument overlays and trajectories. The physical latch indicators remain visible. |
| Save frame / Record | Download a PNG or up to 90 seconds of silent canvas video in supported browsers. Start playback, press Record and press Stop to save. |

Earth motion pauses with the simulation. Moving the slider back to the same time restores the same view. The trainer opens on its exterior camera and runs on a separate clock. See [camera and recording notes](docs/operations.md#camera-and-recording) for performance and accessibility settings.

## Two ways a return can fail

In **Biased camera**, the controller steers toward a false center. The simulated vehicle slows down to about 0.1 mm/s but is still 120.6 mm from its port on the last attempt. The latch requires a three-dimensional distance of at most 50 mm and a speed of at most 25 mm/s. Nova times out and retreats.

![Nova's port-plane display at 12 minutes 30 seconds with lateral displacement outside the green ring](docs/port-plane.png)

In **Stereo survey**, trial 85 reaches the port plane limit *before* its planned capture. Replay seed `665238` to see the retreat at 11:39. Even a small static bias can interact with transient tracking errors.

## Explore the workspaces

| Workspace | What to try |
| --- | --- |
| Flight deck | Scrub both return paths, branch the mission with a command and follow either deputy through capture. |
| Scenario | Edit individual orbital elements, track facilities and sensor targets, inspect access windows, export Earth-fixed ephemerides and connect Python or MATLAB. |
| Mission plan | Change any of 37 numeric inputs, select a preset fault and rerun the current timeline. Import current or older mission plans. |
| Docking trainer | Fly with keyboard or touch controls, switch to assisted flight, inspect a top view and download the 10 Hz training trace. |
| Fleet | Schedule up to 12 satellites and 24 targets over 1–24 hours. Try outages, sunlight limits and one-hop relays. |
| Recovery | Rank interventions, inspect before-and-after telemetry and replay gains or losses on matched seeds. |
| Research notebook | Check 15 numerical criteria, inspect convergence and compare against an inertial gravity replay. |
| Ground | Rotate the globe or follow the flat map. Check elevation, handovers and actual data delivery. Jump to any forecast peak up to 24 hours ahead. |
| Systems | Scrub nine channels, read thermal and battery margins, filter the flight recorder and export selected samples. |
| Design lab | Compare a saved reference to the active run. Explore two variables with up to 49 designs and 25 trials each. |
| Stress test | Run seeded trials and calibration sweeps. Replay individual failures and inspect Wilson confidence intervals. |
| Review | Inspect 13 plots, eight engineering checks, latch readings and abort reasons. Export telemetry, a JSON report or print the review. |

![Ground station access, orbital arc and survey recorder](docs/ground.png)

**Missions** holds up to 20 local snapshots and six guided challenges. **Pin** keeps a reference in the Design lab. Save portable JSON before switching browsers or moving the HTML file.

[Practice approach](docs/trainer.png) · [Design study](docs/design.png) · [Flight review](docs/review.png) · [Calibration sweep](docs/calibration.png)

## Seventeen starting scenarios

These results are for seed 42. All times and outcomes come from the simulator.

| Scenario | Change | Stereo time | Docked | Last event |
| --- | --- | ---: | ---: | ---: |
| Stereo survey | 56 m baseline, staggered return | 150 s | 2/2 | 11:45 |
| Lost contact | Nova holds for 30 seconds | 150 s | 2/2 | 12:15 |
| Biased camera | 120 mm offset at the gate | 150 s | 1/2 | 14:10 |
| Weak actuator | Aster loses 88% of thrust on return, wider span | 150 s | 1/2 | 11:45 |
| Power shortage | Panels disconnected, low initial charge, changed phase | 82 s | 0/2 | 06:34 |
| Wide formation | 108 m baseline with revised timing, thrust, budget and calibration | 220 s | 2/2 | 14:55 |
| Precision capture | Eight seconds of continuous alignment | 150 s | 2/2 | 11:38 |
| Gyro recovery | Loss and restoration of attitude control | 150 s | 2/2 | 11:51 |
| Jammed collar | Nova cannot latch | 150 s | 1/2 | 14:10 |
| Camera recovery | Reset after a biased approach | 150 s | 2/2 | 11:52 |
| Simultaneous return | Same final approach clock | 150 s | 2/2 | 10:54 |
| Polar mapping | Inclined orbit and longer survey | 300 s | 2/2 | 14:15 |
| Recorder overflow | Tiny recorder and slow radio | 150 s | 2/2 | 11:45 |
| Thermal limit | Hot start and higher array output | 0 s | 0/2 | 02:45 |
| No ground contact | Single receiver out of view | 150 s | 2/2 | 11:45 |
| Long eclipse | Reduced battery and extended survey | 255 s | 0/2 | 09:28 |
| Coordinated holds | Two timed holds | 150 s | 2/2 | 12:15 |

The flight objective requires both latches and 90% of the requested stereo time. The independent recorder and delivery checks can fail on an otherwise successful flight.

## Reproduce a result in the terminal

Use Node.js 22 or 24. There are no npm dependencies.

```sh
node cli.js --preset "Biased camera" --csv flight.csv
node cli.js --set seed=665238 --save replay.json
node cli.js --plan replay.json
node cli.js --preset "Wide formation" --runs 100 --csv trials.csv
node cli.js --preset "Jammed collar" --command 710:1:restore --view report
node cli.js --view link --csv ground.csv
node cli.js --view passes --hours 24 --csv contacts.csv
node cli.js --grid span,bias,5 --runs 10 --csv designs.csv
node cli.js --view verify --csv residuals.csv
node cli.js --view fleet --fleet-file docs/coastal-watch.json --csv targets.csv
node cli.js --view recovery --preset "Jammed collar" --pairs 25 --csv pairs.csv
node study.js > study-output.json
node cli.js --help
```

A single run writes a JSON summary to standard output. With `--runs`, the summary describes the batch. CSV and saved plans use new paths to prevent overwriting prior results.

The recovery command tests the top-ranked intervention. The [replication script](study.js) instead fixes the reset time at 710 seconds and also runs five fleet experiments and the audit for every preset. See the [research guide](docs/research.md) for expected outputs and limitations.

## Develop and verify

```sh
node --test
node build.js
node tests/randomized.js 1000
python tests/integration.py
```

Keep the **Tandem** brand, the **Tandem CubeSat Studio** title and the download filenames `Tandem.html` and `Tandem.zip` unchanged across updates.

The build creates `dist/Tandem.html`. After changing the source, copy the rebuilt file to `Tandem.html` in the repository root. CI runs the numerical and command-line tests on both Node versions and checks the bundled application byte for byte against a fresh build.

The optional randomized sweep checks numerical bounds, per-frame data conservation, terminal states and latch tolerances over reproducible inputs. The browser suites use Python Playwright and Chromium. After building, run all five scripts below. Set `CHROMIUM_PATH` if using an existing Chromium executable. They exercise the source and standalone builds offline. The operations suite checks eleven viewport widths from 320 to 1650 pixels.

```sh
python tests/projects_smoke.py
python tests/browser_smoke.py
python tests/studio_smoke.py
python tests/cinema_smoke.py
python tests/operations_smoke.py
python tests/scenario_smoke.py
```

| Module | Responsibility |
| --- | --- |
| [Dynamics](src/dynamics.js) | Closed-form relative motion, reference trajectories, feedback and seeded noise |
| [Mission](src/mission.js) | Vehicle state machines, power, faults, event recorder and success criteria |
| [Analysis](src/analysis.js) | Trials, paired settings, Wilson interval, serialization and CSV |
| [Scene](src/scene.js) | Spacecraft meshes, camera projection and port-plane instrument |
| [Horizon](src/horizon.js) and [WebGL renderer](src/planet-gl.js) | Spherical Earth, moving geography, cloud layers, atmospheric glow and eclipse lighting |
| [Camera controls](src/cinema.js) | Motion preferences, expanded view, frame downloads and local video recording |
| [Project format](src/projects.js), [workspace](src/workbench.js) and [gallery](src/covers.js) | Templates, local project library, file exchange and navigation |
| [Interface](src/app.js) | Playback, plan editing, experiments, plots and downloads |
| [Avionics](src/avionics.js) | Command rules, relative angles, battery and thermal accounting |
| [Pilot](src/pilot.js) | Fixed-step translation trainer, capture logic and trace |
| [Network](src/network.js) | Rotating Earth, visibility, station selection, pass forecast and payload queue |
| [Trades](src/trades.js) | Scenario checks, reports, paired design grids and non-dominated candidates |
| [Challenges](src/challenges.js) | Guided exercises, allowed edits and objective checks |
| [Studio](src/studio.js) and [instruments](src/instruments.js) | Operator controls, exercise history, globe, reticle and interactive comparisons |
| [Fleet](src/fleet.js) and [atlas](src/atlas.js) | Orbit phasing, target admission, power, radio scheduling and interactive maps |
| [Recovery](src/recovery.js) | Intervention construction, ranking and held-out comparisons |
| [Verification](src/verification.js) | Independent integration, step refinement, accounting residuals and event checks |
| [Operations](src/operations.js) | Fleet editor, synchronized replays, research notebook and exports |
| [Scenario](src/scenario.js) and [interface](src/scenario-ui.js) | Orbital propagation, access search, coverage, radio geometry, plots and scenario editing |
| [Session server](connect.js), [Python](tandem.py), [MATLAB](TandemClient.m) and [script exports](src/scripts.js) | Local automation, custom numeric channels and file exchange |
| [Tests](tests) | Independent numerical cross-checks, regression cases, CLI and browser exercises |

## Scope and license

This educational simulation combines linear relative motion with simplified attitude, thermal and communication models. The 8U and 2U labels describe a concept. The project does not establish mechanical fit, docking safety, flight readiness or real mission reliability. It contains no spacecraft flight data. See the [model notes](docs/model.md) for numerical assumptions and omissions.

Released under the [MIT License](LICENSE). Copyright © 2026 Kousikeyan V M (koushivm).

Made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). The [model notes](docs/model.md) describe how the offline map was derived.
