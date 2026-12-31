# Tandem · CubeSat Mission Studio

[![Verify Tandem](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/verify.yml/badge.svg)](https://github.com/koushivm/tandem-cubesat-studio/actions/workflows/verify.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-73dcbc)](LICENSE)

**Can a pair of small satellites fly a stereo survey and make it home when their cameras disagree with reality?**

Kestrel, a simulated 8U carrier, releases two 2U satellites called Aster and Nova. Fly them to opposite viewpoints in low Earth orbit, collect simultaneous observations and bring each back to its own port. Change a design parameter, inject a fault and replay the moment a mission goes wrong.

[**Open the standalone file on GitHub**](Tandem.html) · [Model and assumptions](docs/model.md) · [Reproduction guide](docs/experiments.md)

![Tandem flight deck showing the two deputies at their survey stations above Earth](docs/flight-deck.png)

## Try it in one minute

1. Open [Tandem.html](Tandem.html), click **Download raw file** in the GitHub file toolbar and open the downloaded HTML in a modern browser. It works offline. You can also clone this repository and open `index.html`.
2. The first view opens 20 seconds into the survey. Drag the map to rotate. Click restart to see deployment, then play at 25×. The top timeline follows Aster and the lower one follows Nova.
3. Choose **Biased camera** in the scenario menu and go to **Review**. Set the plot to **Tracking error**. Select the capture timeout at **12:30** to inspect Nova's final miss.
4. Choose **Stereo survey → Stress test → Calibration sweep**. Run 100 trials per setting, select the 7 mm row and filter to **Misses only**. Replay trial 85. Its failure has a different cause.

The app runs entirely on your machine. No API keys, accounts, build step or external assets are needed. Use **Save plan** to keep an experiment before closing the tab.

## Watch both ports latch

In **Stereo survey**, press **Replay docking**. The camera returns to the formation and starts at T+09:49 at 5× speed. Aster attaches to port A at T+10:50 and stays visible as Nova closes on port B at T+11:45. Green retaining jaws appear only when the simulator accepts a capture. The final frame shows both satellites attached to the outside of Kestrel. Drag to inspect the connection or select **Top view**.

![Aster and Nova attached at opposite ends of Kestrel with both ports locked](docs/docked.png)

The spacecraft are enlarged to make the mating surfaces visible. Use the numeric range and speed for measurements. For a missed latch, try **Biased camera** and inspect T+11:45. Nova remains separate while Aster stays attached.

## Two ways a return can fail

In **Biased camera**, the controller steers toward a false center. The simulated vehicle slows down to about 0.1 mm/s but is still 120.6 mm from its port on the last attempt. The latch requires a three-dimensional distance of at most 50 mm and a speed of at most 25 mm/s. Nova times out and retreats.

![Nova's port-plane display at 12 minutes 30 seconds with lateral displacement outside the green ring](docs/port-plane.png)

In **Stereo survey**, trial 85 reaches the port plane limit *before* its planned capture. Replay seed `665238` to see the retreat at 11:39. Even a small static bias can interact with transient tracking errors.

## Six starting scenarios

These results are for seed 42. All times and outcomes come from the simulator.

| Scenario | Change | Stereo time | Docked | Last event |
| --- | --- | ---: | ---: | ---: |
| Stereo survey | 56 m baseline, staggered return | 150 s | 2/2 | 11:45 |
| Lost contact | Nova holds for 30 seconds | 150 s | 2/2 | 12:15 |
| Biased camera | 120 mm offset at the gate | 150 s | 1/2 | 14:10 |
| Weak actuator | Aster loses 88% of thrust on return, wider span | 150 s | 1/2 | 11:45 |
| Power shortage | Panels disconnected, low initial charge, changed phase | 82 s | 0/2 | 06:34 |
| Wide formation | 108 m baseline with revised timing, thrust, budget and calibration | 220 s | 2/2 | 14:55 |

## Workspaces

- **Flight deck** shows 3D trajectories, a rotating reference grid, two tracking cameras, a close-range port display on wide screens, eclipse state and per-second telemetry. Space toggles playback and arrow keys step through time when a form control does not have focus.
- **Mission plan** exposes 17 numeric inputs and five fault choices including nominal operation. Validated JSON plans transfer between the browser and command line.
- **Stress test** repeats a plan with deterministic seeds, reports a Wilson interval and Δv percentiles, and links individual trials to replay. Paired calibration sweeps hold the random draws fixed across settings.
- **Review** provides six synchronized plots, pre-latch measurements, abort reasons, a printable report and long-format telemetry CSV.

[View the mission review](docs/review.png) · [View a 1,000-run calibration sweep](docs/calibration.png)

## Reproduce a result in the terminal

Use Node.js 22 or 24. There are no npm dependencies.

```sh
node cli.js --preset "Biased camera" --csv flight.csv
node cli.js --set seed=665238 --save replay.json
node cli.js --plan replay.json
node cli.js --preset "Wide formation" --runs 100 --csv trials.csv
node cli.js --help
```

A single run writes a JSON summary to standard output. With `--runs`, the summary describes the batch. CSV and saved plans use new paths to prevent overwriting prior results.

## Develop and verify

```sh
node --test
node build.js
```

The build creates `dist/Tandem.html`. After changing the source, copy the rebuilt file to `Tandem.html` in the repository root. CI runs the numerical and command-line tests on both Node versions and checks the bundled application byte for byte against a fresh build.

The optional browser test uses Python Playwright and Chromium. Install them in a virtual environment, build the app and run `python tests/browser_smoke.py`. Set `CHROMIUM_PATH` to use a local Chromium executable. It exercises the source and standalone builds offline at eight viewport widths.

| Module | Responsibility |
| --- | --- |
| [Dynamics](src/dynamics.js) | Closed-form relative motion, reference trajectories, feedback and seeded noise |
| [Mission](src/mission.js) | Vehicle state machines, power, faults, event recorder and success criteria |
| [Analysis](src/analysis.js) | Trials, paired settings, Wilson interval, serialization and CSV |
| [Scene](src/scene.js) | Procedural Earth, spacecraft meshes, camera projection and port-plane instrument |
| [Interface](src/app.js) | Playback, plan editing, experiments, plots and downloads |
| [Tests](tests) | Independent numerical cross-checks, regression cases, CLI and browser exercises |

## Scope and license

This is an educational, translational simulation. The 8U and 2U labels describe a concept. The project does not establish mechanical fit, docking safety, flight readiness or real mission reliability. It contains no spacecraft flight data. See the [model notes](docs/model.md) for numerical assumptions and omissions.

Released under the [MIT License](LICENSE). Copyright © 2026 Kousikeyan V M (koushivm).
