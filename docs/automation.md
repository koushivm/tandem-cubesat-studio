# Orbital scenarios and scripting in Tandem

[Overview](../README.md) · [Example scenario](indian-ocean.json) · [Python client](../tandem.py) · [MATLAB client](../TandemClient.m) · [Share a study](../CONTRIBUTING.md)

## Choose a workflow

| Goal | Start here | Requirements |
| --- | --- | --- |
| Edit orbits, inspect passes and export data | Open `Tandem.html` and select **Scenario** | A modern browser |
| Write your own formula against the displayed samples | **Python & MATLAB → Work offline** | Python 3 or MATLAB on your computer |
| Run a parameter sweep with no open browser | `Tandem()` in Python or `node connect.js --run` | Source folder, Node.js 22 or 24 and Python for the client |
| Control a displayed scenario and exchange custom curves | `node connect.js` and the printed session URL | Source folder, Node.js and Python or MATLAB |

The implementation is independent of STK. It uses its own scenario files, dynamics and local API. It does not parse STK project files, require STK or provide the complete STK object model. MATLAB runs separately and requires a working installation for local use. The Python client uses only the standard library.

## First experiment

Open the default **Indian Ocean survey**, or load [indian-ocean.json](indian-ocean.json) using **Scenario → Open**. The example begins at 04:30 UTC on 2 January 2027. The initial display seeks to one minute before the first peak when possible. Drag the time slider left to inspect the epoch.

1. Select **Kestrel** under Satellites and **Chennai** under Ground sites. Each list keeps one selection. The edit button follows the last list you used. Click **Next pass** to jump to the next maximum elevation. It wraps to the first peak at the end.
2. Choose **Access**. Select a green segment to load its spacecraft and peak time. The orange cursor follows playback. The polar plot places north at the top and the zenith at the center. A gray position marker above the horizon may still be outside the access constraints.
3. In **Pass report**, select a peak in the Canberra row. The example contains a pass with a negative link margin. Geometric access alone does not guarantee usable reception.
4. Choose **Graphs** and plot Doppler. Positive values indicate decreasing range. Select a position on the plot to move the time cursor. Green shading indicates geometric access. Plotted RF values below the horizon are mathematical extrapolations.
5. Use **Properties** to change the epoch, duration, sampling interval and radio settings. Use **+** to create satellites, facilities or targets. Facilities use the elevation mask. Targets must also lie inside the spacecraft's nadir-facing sensor cone.
6. Save the work with **Save scenario**. **Use flight orbit** starts a new single-spacecraft case using the current flight's initial altitude, node, inclination, phase along the orbit, home coordinates and elevation mask. It sets the inertial node to match the initial Earth-fixed direction at the demo epoch. The flight deck retains its own clock and plan.

![Surface tracks with a Doppler plot for the selected spacecraft](ground-tracks.png)

The globe exaggerates height to make low orbits visible. It shows the instantaneous ellipse. The flat view draws one period of the ground track centered on the current time, including extrapolated points outside the scenario. The yellow boundary is the selected path's elevation or sensor footprint. A line to the selected site indicates access. The coverage calculation uses the numerical positions.

## A custom curve without a server

![Offline script downloads and live session examples](automation.png)

Choose **Python & MATLAB** and download either script. The source contains a copy of the current inputs and a numeric matrix with columns for elapsed seconds, elevation in degrees, range in km, range rate in km/s, RF margin in dB and geometric access as 0 or 1. It contains no session identifier.

- Run `python tandem_study.py` in the download folder. In MATLAB open `tandem_study.m` and choose **Run**.
- Each script calculates one-way propagation delay in milliseconds and creates `Tandem-python.json` or `Tandem-matlab.json` beside the script. Rename an existing output before rerunning. Use **Open result** or **Scenario → Open** to display the curve.
- Replace the model with your own calculation and update its name and unit. For ideal round-trip time use `2000 * range_km / 299792.458` in Python or `@(data) 2000 .* data(:,3) ./ 299792.458` in MATLAB. These examples assume instantaneous turnaround and ignore motion during the signal transit.
- Return one finite number per row, including the final timestamp, with magnitude at most 10¹⁵. Keep a saved copy before switching paths or modifying the scenario. The browser clears a curve after a model or selection change. A plotted external curve interpolates linearly between sample times. The input data stays on your computer.

## Live session

Open the source folder in a terminal and run `node connect.js`. This starts a loopback-only server on a free port. Open the entire printed URL in a browser. Reuse that terminal URL in the client, including its fragment. The browser removes the fragment from the address bar after connecting. Use the terminal URL again to reconnect after a refresh. Keep it private. Stop the process with Ctrl+C when finished. Saved JSON is portable across sessions.

The server holds one shared scenario in memory. Python and MATLAB clients request a snapshot. **Analyze** computes a private result. **Publish** updates the shared scenario only if the client still holds the current revision. A clean, visible browser checks for updates every two seconds. Browser edits stay local until **Publish to session**. If another client publishes first, save your local edits, pull the latest revision and deliberately reapply your change. Do not publish private data to a shared workstation.

### Python

Run Python from the folder containing `tandem.py`. The following study is independent of the browser. Use `Tandem(input("Session URL: "))` instead of `Tandem()` to connect, then call `t.publish()` to update the display. A sweep restores the original parameter when it finishes.

```python
from tandem import Tandem
t = Tandem()
t.select("Kestrel", "Chennai")
for inclination, seconds, gap in t.sweep("inclination_deg", [30, 52, 60]):
    print(inclination, round(seconds, 2), round(gap, 2))

t.add_satellite("Research", inclination_deg=80, perigee_km=600, apogee_km=750)
t.add_site("Delta", 10.9, 79.8, kind="Target", mask_deg=12)
t.select("Research", "Delta")
r = t.analyze()
delay = [v["range_km"] / 299.792458 for v in r["samples"]]
t.channel("One way delay", "ms", delay)
t.save("research.json")
```

The three inclinations in the supplied example give 981.66, 449.53 and 433.30 s of geometric access respectively. Increasing inclination alone need not improve a particular station's coverage. This experiment holds the node, epoch and initial anomaly fixed. Try several starting epochs before generalizing. To open a previous result use `t.load("research.json")`.

### MATLAB

Set the current folder to the repository root, start a fresh session and run the following in the Command Window. The client uses MATLAB web and JSON functions. Satellite and site indices in MATLAB start at one. The client translates to zero-based indices on the wire. Selecting by name avoids manual index conversion.

```matlab
t = TandemClient(input('Session URL: ', 's'));
t.select('Kestrel', 'Chennai');
r = t.analyze();
disp(r.pair.covered_s)
plot([r.samples.time_s] ./ 60, [r.samples.elevation_deg])
xlabel('Elapsed time (min)')
ylabel('Elevation (deg)')

t.addSatellite('Research', struct('inclination_deg',80,'perigee_km',600,'apogee_km',750));
t.addSite('Delta', 10.9, 79.8, 'Target', 12);
t.select('Research', 'Delta');
r = t.analyze();
t.channel('One way delay', 'ms', [r.samples.range_km] ./ 299.792458);
t.publish();
t.saveScenario('research-matlab.json');
```

Use `t.pull()` after a browser edit, or `t.openScenario('research-matlab.json')` to read a saved scenario. Read or modify orbital elements through `t.Scenario.satellites(1)` in MATLAB or `t.scenario["satellites"][0]` in Python. A newly added satellite inherits unspecified fields from the first satellite. Recompute a custom curve whenever you change fields directly through either client.

### Docking and fleet automation

The same clients can run the original mission model independently of the orbital display. The following experiment keeps the fault at 685 s and appends one command. Vehicle IDs for mission commands are always 0 for Aster and 1 for Nova.

```python
flight = t.mission("Jammed collar", parameters={"seed": 42},
                   commands=[{"id": 1, "at": 710, "action": "restore"}],
                   fleet={"hours": 2})
print(flight["flight"]["summary"]["duration"])
print(flight["verification"]["pass"])
```

```matlab
cmd = struct('id',1,'at',710,'action','restore');
result = t.mission('Jammed collar', struct('seed',42), cmd, struct('hours',2));
disp(result.flight.summary.duration)
disp(result.verification.pass)
```

Both return a 715 s mission with two locked ports, 1,432 spacecraft telemetry rows and a two-hour follow-on fleet result. Omit the fleet argument to skip the campaign. The [flight model](model.md) and [research guide](research.md) describe the separate controller, energy, recovery and scheduling assumptions.

## Data contract

| Input or output | Meaning |
| --- | --- |
| Scenario JSON | `type` is `Tandem scenario`. `scenario` contains properties, 1–8 satellites and 1–12 sites. `satellite` and `site` select a zero-based pair. Optional `channel` contains name, unit and values. |
| Epoch and time | Whole-second ISO UTC in years 2000–2099. Horizon 10–1,440 whole minutes. Output spacing 5–120 whole seconds. The last interval may be shorter. |
| Satellite | Perigee and apogee heights 160–40,000 km. Inclination 0–180°, RAAN, argument of perigee and initial mean anomaly 0–360°. Sensor half-angle 1–90°. Model is `Kepler` or `J2`. |
| Site | Geocentric latitude ±90°, east-positive longitude ±180°, minimum elevation 0–89°. Object names must be unique. |
| Samples CSV | Selected path only. Earth-fixed XYZ in km and velocity in km/s, latitude, longitude, altitude, range, range rate, azimuth, elevation, off-nadir angle, geometric access, sunlight, Doppler, free-space loss, power and margin. Optional `external` column uses the imported unit. |
| Passes CSV | All satellite/site windows, start and stop UTC, elapsed seconds, peak elevation, range and margin at that peak. |
| Report JSON | Active document, selected pair, samples, orbital summary, all windows and per-site union coverage. Use **Save scenario** for files to reopen. |

The [reference input](indian-ocean.json) illustrates the exact field names. Generate a fresh example with `node connect.js --example`. Run the calculation with `node connect.js --run docs/indian-ocean.json`. Use `node connect.js --mission experiment.json` for the original mission, with optional keys `preset`, `parameters`, `commands` and `fleet`.

The service authenticates API requests with the current session key in the `X-Tandem` header. GET `/state` returns a document and revision. GET `/revision` reads just the revision. POST `/analyze` accepts a document. POST `/mission` accepts an experiment. POST `/publish` accepts a document with its expected revision and returns HTTP 409 on a stale edit. Requests are JSON with a 1.5 MB body limit. The endpoints exchange data only. Do not expose the server through a network relay.

## Model and numerical checks

The [engine](../src/scenario.js) uses a spherical Earth with R = 6378.137 km, μ = 398600.4418 km³/s² and J₂ = 0.00108262668. The original docking model uses a different effective radius. Importing a flight reproduces its starting direction and nominal altitude. The two clocks can drift over time.

1. For perigee and apogee radii rₚ and rₐ, compute a = (rₚ + rₐ)/2, e = (rₐ − rₚ)/(2a), n = √(μ/a³). Propagate mean anomaly by nt. Solve E − e sin E = M with Newton iteration. The orbital-plane coordinates are a(cos E − e) and a√(1 − e²) sin E. Rotate by the argument of perigee, inclination and Earth-fixed node. Velocity differentiates the same motion including frame rotation.
2. With p = a(1 − e²) and K = 1.5 J₂ n (R/p)², the optional secular approximation adds node rate −K cos i and apsidal rate K(5 cos²i − 1)/2. Mean anomaly stays Keplerian. Short-period effects, the J₂ correction to mean anomaly, drag and higher harmonics are omitted.
3. Approximate Greenwich sidereal angle by 280.46061837° + 360.98564736629° × D, where D counts days since J2000 noon. UTC approximates UT1. The [US Naval Observatory sidereal time notes](https://aa.usno.navy.mil/faq/GAST) give more precise alternatives. The [solar approximation](https://aa.usno.navy.mil/faq/sun_approx) supplies the direction for a cylindrical Earth shadow. There is no penumbra, atmospheric refraction or terrain model.
4. Project satellite minus site position onto the site's east, north and up axes. Azimuth is measured clockwise from north and becomes undefined at zenith. Range rate is the relative velocity projected onto the line of sight. For a target require both elevation and sensor clearance. Sample every 10 s, then refine local maxima and minima of signed footprint clearance, including at the scenario boundaries. This brackets short contacts and gaps between samples. Bisect sign changes until the bracket is below 1 ms. Tangencies or multiple unresolved extrema within one interval may still be missed. The numerical bracket describes the search precision only. The peak search samples every 20 s then refines locally.
5. Free-space loss is 20 log₁₀(4πρf/c), with range ρ in km, frequency f in Hz and c = 299792.458 km/s. Received dBm = EIRP in dBW + 30 + receive gain − other losses − free-space loss. Subtract sensitivity to get link margin. First-order Doppler is −f times range rate divided by c. Fixed gains omit antenna patterns, polarization, fading, interference, coding and pointing errors.
6. Merge overlapping access windows per site before integrating coverage. Gaps include the start and end of the study. A facility can geometrically see more than one satellite at a time. Use **Fleet** for receiver scheduling and recorder accounting.

### Reference results and verification

| Indian Ocean survey | Expected output |
| --- | ---: |
| Satellite/site pairs | 12 |
| Geometric windows over six hours | 11 |
| Samples on the selected path | 721 |
| Kestrel to Chennai access, clipped at epoch | 450.023 s |
| Peak elevation / elapsed time | 74.442° / 216.116 s |
| Range / RF margin at peak | 528.374 km / 14.245 dB |
| Chennai coverage from all satellites | 13.813% |
| One-way delay at epoch | 5.35657 ms |

Run `node --test` and `python tests/integration.py`. The [numerical tests](../tests/scenario.test.js) independently check circular motion, energy and angular momentum conservation, differentiation of the rotating-frame position, limiting sensor angles, eclipse, interval boundaries, merged gaps and radio units. [Browser tests](../tests/scenario_smoke.py) exercise the saved-file round trip and both directions of a live session. Run `addpath('tests')` and `test_tandem(input('Fresh session URL: ', 's'))` in MATLAB against a new session to test the bridge.

These exercises assess consistency of a simplified teaching model. They cannot establish navigation accuracy, operational coverage guarantees, flight safety or parity with an external commercial solver.

### Optional independent propagation

With NumPy and SciPy installed, run `python tests/reference_orbit.py`. This switches the three demo orbits to Kepler mode, changes their arguments of perigee and raises the third apogee to 33,900 km. A bracketed root solver and Euler rotations initialize an inertial trajectory. SciPy integrates point-mass gravity with DOP853, then transforms positions back to the rotating frame. The test compares 2,163 positions and checks for less than 1 mm peak numerical disagreement. The gravity constant and Earth rotation convention are shared. This test does not assess the J₂ approximation or measure real spacecraft accuracy.
