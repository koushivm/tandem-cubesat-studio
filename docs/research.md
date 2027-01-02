# Tandem research guide

[Start the simulator](../README.md#try-it-in-one-minute) · [Flight model](model.md) · [Mission exercises](operations.md) · [Share a study](../CONTRIBUTING.md)

Tandem is a deterministic teaching simulator. It lets you ask three different questions.

| Question | Where to look | Evidence to keep |
| --- | --- | --- |
| Did we accomplish the mission? | Flight deck, Review and Fleet | Capture measurements, stereo time, delivered targets and queue |
| Would a change have helped? | Recovery, Stress test and Design lab | Paired outcomes, changed inputs and failure causes |
| Did the program compute what the model specifies? | Research notebook | Residuals, time of peak difference and step refinement |

A failed mission can be a correct simulation. Numerical agreement alone cannot establish how a real vehicle will perform. The example studies below use synthetic inputs, with no measured flight telemetry or external tracking feed.

## Reproduce the worked examples

From the repository root, use Node.js 22 or 24. No package installation is required. Choose a new filename when redirecting standard output. Shell redirection replaces an existing file.

```sh
git rev-parse HEAD
node --version
node --test
node study.js > study-output.json
node cli.js --view fleet --fleet-file docs/coastal-watch.json --csv targets.csv
node cli.js --view verify --csv checks.csv
node cli.js --view recovery --preset "Jammed collar" --pairs 25 --csv pairs.csv
```

[study.js](../study.js) writes the complete starting plan, five network settings and summaries, the two recovery plans, paired trials, a reset timing sweep and verification metrics for all 17 scenarios. The verification view and the study return exit status 2 if an applicable audit check fails. A non-recovered spacecraft alone does not cause this status. The CLI refuses to overwrite CSV files.

The study fixes Nova's reset at 710 s. The recovery CLI screens interventions and tests its first-ranked candidate, a reset 5 s after the warning for this preset. Use the study's `recovery.paired_trials` for the fixed 710 s result. Record the Git commit along with the output, since a saved plan contains inputs and does not freeze the program.

## Study A — When does the last image arrive?

![Six satellites, ground stations and observation targets](fleet.png)

Open **Fleet → Open fleet** and select [coastal-watch.json](coastal-watch.json). This loads the associated mission too. Keep a copy of your previous plan first. Play the globe, select **Map** to inspect the [global routes](world-map.png) and select a **Delivered** event to inspect the corresponding time. Use **Configure** to change the horizon or network. The **Compare** table and the columns below use seconds since fleet start. Last receipt counts completed images only.

| Six-hour campaign | Captured | Delivered | Received MB | Via relay MB | Points | Last completed image (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Coastal watch | 12 | 12 | 90 | 30 | 23 | 12,640 |
| Single spacecraft | 4 | 4 | 30 | 0 | 6 | 18,450 |
| Direct links only | 12 | 12 | 90 | 0 | 23 | 13,090 |
| Sunlit targets only | 6 | 6 | 45 | 15 | 10 | 12,640 |
| All receivers disabled | 12 | 0 | 0 | 0 | 0 | — |

The controlled comparison is the first and third rows. At equal completion and score, allowing a relay moved final receipt forward by 450 s, or 7 min 30 s. The other rows change which images finish. Always compare counts alongside completion times. A missing time means no image arrived during the horizon. The receiver outage control leaves 90 MB queued.

### Clock, geometry and visibility

The initial flight ends at 705 s in this example. Fleet begins a hypothetical campaign at that instant, even if the source flight failed. K01 takes the initial recorder backlog and the lower of the two final deputy charges. Other spacecraft begin with empty recorders and the planned launch charge. The fleet is a set of hypothetical observing platforms, independent of the two docking vehicles.

- The reference uses a spherical Earth of radius R = 6371 km, altitude H = 510 km, radius r = R + H, inclination 51.6° and gravitational parameter μ = 398600.435507 km³/s². Mean motion is n = √(μ/r³). Earth turns at ω = 2π / 86164.1 rad/s.
- For P planes and S spacecraft per plane, use zero-based plane j and slot k. Relative to the plan, add 360° j/P to node longitude and 360° (k + j/P)/S to initial orbital angle. In Earth-fixed coordinates the node advances by −ωt and the orbital angle by nt. Here t includes the starting flight. The orbit is circular. The simulator permits coincident or crossing tracks and does no collision screening.
- Each scheduling slot spans [t, t + 10 s). Evaluate geometry at its midpoint. Display the initial queue and charge at the left boundary and credit completion at the right. Very short passes can fall between samples. A station outage includes its start and excludes its end.
- For spacecraft and site unit vectors with dot product c, slant range d = √(r² + R² − 2rRc). Project the line of sight onto the local outward normal to get sin(elevation) = (rc − R)/d. The maximum central angle for minimum elevation ε is acos((R/r) cos ε) − ε. Angles in trigonometric functions are radians. The camera limit and station mask are separate settings.
- The Sun is fixed inertially in the starting plane at initial orbital angle minus launch phase. A ground target is sunlit when its outward unit vector has positive dot product with the Sun direction. Spacecraft use a cylindrical shadow with threshold −√(1 − (R/r)²). Geography, marker sizes and orbit heights on the globe serve as visual aids. Compute distances from telemetry.

### Allocation and conservation

The [scheduler](../src/fleet.js) makes a greedy choice each slot. Each satellite has one role and each receiver can serve one transmission. A request can be captured once. An image must fit in full before admission. Priority scheduling chooses higher priority, then higher elevation. Nearest chooses highest elevation. Delivery first allocates radio links before considering images. An opportunity counts a visible slot up to and including capture, even when a vehicle was otherwise occupied.

The 6 Mb/s camera produces 6 × 10 / 8 = 7.5 MB per image. Data returns in first-in, first-out order and can span slots. The illustrative radio curve is B = radio × (0.18 + 0.82 sin elevation) Mb/s above the mask. Transfer at most 10B/8 MB and at most the available queue. A one-hop relay uses both satellites in the same slot and caps B at 8 Mb/s. For equal radii the chord's minimum radius is r√((1+c)/2), where c now compares the two spacecraft directions. It must clear Earth by at least 10 km. The scheduler prefers larger transferable volumes, then direct links, then higher elevation. A conflict counts a receiver-slot with multiple competing sources.

A complete image earns its assigned priority of 1, 2 or 3. Partial bytes and inherited backlog earn no points. Each slot must satisfy **initial + generated = received + still queued**. Relayed MB are a subset of received MB. The flight model separately accounts for any pre-campaign recorder overflow. The six-hour baseline closes at 0 + 90 = 90 + 0 MB.

Charge changes by (solar input − load) × 10 / (36 × capacity in Wh) percentage points per slot, clamped to [0, 100]. Input is zero in eclipse. At or below the reserve threshold the spacecraft pauses work until it reaches five percentage points above that threshold.

| Mode | Idle | Reserve | Image | Downlink | Forward | Relay |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Assumed load (W) | 2.6 | 0.8 | 6.2 | 5.4 | 4.2 | 6.5 |

There is no cloud forecast, slew model, terrain mask, coding loss, packet retry or global schedule optimization. These are experiment assumptions. The 450 s difference depends on this geometry, starting epoch, queue and scheduling policy.

## Study B — Can a reset arrive too late?

![Jammed collar and alternative flights at a shared time, with validation controls](recovery.png)

Choose **Recovery → Jammed collar**. To test a modified flight instead, select **Active**. The preset is a sandbox. Use **First warning**, set **Nova** to **710** s under **Try a reset**, then choose **Simulate**. Set paired trials to **25** and press **Run pairs**. Inspect individual seeds before exporting CSV and the report. Shorter replays hold their terminal state. **Use on flight deck** explicitly applies the displayed alternative.

The command jams Nova at 685 s. Nominal capture starts at 705 s and requires five consecutive seconds of qualifying alignment. The deadline is 750 s. A successful latch at the deadline takes precedence over timeout. An abort cannot be reversed by resetting faults.

| Delay from jam (s) | Command time (s) | Locked ports | Mission end (s) |
| ---: | ---: | ---: | ---: |
| 5 | 690 | 2 | 710 |
| 25 | 710 | 2 | 715 |
| 60 | 745 | 2 | 750 |
| 65 | 750 | 1 | 850 |
| 66 | 751 | 1 | 850 |

The 745 s command leaves exactly enough time to settle on seed 42. At 750 s the mechanism can be released, but the remaining time is zero. The missed capture leads to a 100 s retreat. The 710 s intervention changes the command list only. The simulation assumes a jam can be cleared by a reset. A physical jam may require different hardware or may be permanent.

### Pairing and interpretation

[Recovery](../src/recovery.js) reruns each candidate. The ranking uses mission success, recovered satellites, number of engineering checks passed, fewer edits, lower combined Δv and shorter duration, in that order. Preflight alternatives may change hardware, calibration or timing. They require a new launch. Warning-based reset times come from the screening case and stay fixed during paired trials.

For trial i from 1 through N, use seed 1 + ((initial seed − 1 + 7919i) mod 999999) on both sides. This excludes screening seed 42. Each pair yields a gain, a loss or an unchanged success flag. The estimated difference in success fraction is (gains − losses)/N. The fixed 710 s command produced **25 gains, zero losses and zero ties**, changing 0/25 to 25/25 in this deterministic sample. Success requires both latches and at least 90% of requested stereo time.

For each side separately, the 95% Wilson interval uses p = successes/N, z ≈ 1.96, center (p + z²/(2N))/(1 + z²/N) and half-width z√(p(1−p)/N + z²/(4N²))/(1 + z²/N). The two intervals are approximately [0%, 13.32%] and [86.68%, 100%]. They describe marginal rates under a binomial interpretation. A paired difference requires its own uncertainty analysis. The seeds are deterministic and only vary modeled uncertainties. The experiment cannot establish reliability in space.

## Study C — How close are the calculations?

![Numerical checks, convergence table and nonlinear gravity discrepancy](notebook.png)

Select **Stereo survey** and open **Research notebook**. Use **Checks CSV** for the worst residuals or **Evidence JSON** for the time series and settings. Select a peak time to inspect the flight. For a deliberately unsuccessful case repeat with **Jammed collar**. For a geometry change try **Wide formation**.

### Same model, different integrator

The [flight model](model.md) uses an analytical transition for linear relative motion. In local radial, along-track and orbit-normal axes (x, y, z), with recorded accelerations a held constant for one second, [verification.js](../src/verification.js) independently evaluates

```text
x″ = 3n²x + 2ny′ + aₓ
y″ = −2nx′ + aᵧ
z″ = −n²z + a_z
```

Classical fourth-order Runge–Kutta (RK4) starts each comparison from the recorded state. Its four slopes sample the start, two midpoints and the end, with weights (1, 2, 2, 1)/6. The result is a local one-step residual. Exclude discrete latch resets and frozen terminal states from that comparison. Continue checking coasting motion after a loss of control, when the power and thermal states are frozen. Check the retained pre-latch readings for finite values and enforce the latch rules separately. Both paths use the recorded control input, so agreement cannot detect an incorrect controller shared by both paths.

The default flight contains 706 timestamps and 1,353 eligible spacecraft steps. Maximum local position residual was about 8.45 × 10⁻¹⁴ m and the largest recorder imbalance was 5.68 × 10⁻¹⁴ MB in the reference run. Floating-point results near roundoff can vary slightly across engines. All 17 presets passed applicable criteria across 22,329 eligible steps, including 50 coasting steps after a loss of control.

| Audit group | What is measured | Absolute limit |
| --- | --- | --- |
| RK4 position and velocity | Euclidean norm of each one-step difference | 10⁻⁸ m and 10⁻⁹ m/s |
| Impulse | Change in accumulated Δv minus acceleration magnitude × 1 s | 10⁻⁹ m/s |
| Battery and thermal step | Recompute the one-second state updates from recorded power | 10⁻⁸ percentage points and 10⁻⁸ °C |
| Science gate and clock | Eligible simultaneous observations and accumulated seconds | Zero mismatches |
| Production and data balance | Science seconds × payload / 8, then production minus delivery, loss and backlog | 10⁻⁷ MB each |
| Orbital radius and period | Unit-vector norm error scaled by radius, and 2π/n discrepancy | 10⁻⁸ km and 10⁻⁸ s |
| Time base and finite state | Sequential one-second samples and finite numeric state | Zero errors |
| Latch logic | First lock, range, speed, attitude, angular rate, inhibition, settling and persistence | Zero errors when applicable |
| Step refinement | Absolute difference between observed order at 15 s and 4 | 0.12 |

These are software regression thresholds. The position and speed capture gates are separately 50 mm and 25 mm/s. A flight with no observed latch shows the latch check as unavailable. For a failure inspect the largest absolute residual, its unit, spacecraft and sample time. Keep the plan and evidence file together.

### Step refinement

Use a separate 600 s propagation with initial position (30, −15, 6) m, velocity (0, 0.03, 0.005) m/s and constant acceleration (2, −1, 1) × 10⁻⁵ m/s². Compare final position against the analytical solution. The observed order at h is log₂(error at 2h / error at h).

| Step h (s) | Position error (m) | Order |
| ---: | ---: | ---: |
| 120 | 4.7090 × 10⁻⁴ | — |
| 60 | 2.8596 × 10⁻⁵ | 4.042 |
| 30 | 1.7601 × 10⁻⁶ | 4.022 |
| 15 | 1.0915 × 10⁻⁷ | 4.011 |
| 7.5 | 6.7945 × 10⁻⁹ | 4.006 |

### Different gravity model, same commands

The second comparison accumulates an open-loop trajectory. Start the circular carrier at (r, 0, 0) in an inertial plane, with r in metres. Convert each deputy's local initial velocity to (x′ − ny, y′ + n(r + x), z′). Integrate inertial position **q** under −μ**q**/‖**q**‖³ plus the recorded local acceleration rotated by nt, using μ = 3.98600435507 × 10¹⁴ m³/s². Rotate the acceleration at every RK4 substage. At each whole second rotate the propagated position back, subtract the circular carrier and compare with the simulated relative position. Stop before a latch reset or at the end of controlled motion. The plotted quantity is the Euclidean separation in mm. RMS includes the initial zero sample.

| Flight | Aster peak (mm) | At (s) | Nova peak (mm) | At (s) |
| --- | ---: | ---: | ---: | ---: |
| Stereo survey | 0.02390 | 649 | 0.03052 | 704 |
| Wide formation | 0.15903 | 839 | 0.19255 | 894 |

The default step is 0.5 s. [Tests](../tests/operations.test.js) check a coincident free-flying deputy and repeat the nonlinear propagation at a finer step. These differences include linearization, integration and subtraction errors. Wide formation changes timing and thrust as well as span. Isolating the effect of span requires holding those other inputs fixed. Neither model includes atmospheric drag, nonspherical gravity, flexible contact, navigation hardware or real sensor calibration.

## References and extensions

- [MIT OpenCourseWare, Astrodynamics, Lecture 26](https://ocw.mit.edu/courses/16-346-astrodynamics-fall-2008/resources/lec_26/) gives the background for the Clohessy–Wiltshire equations. Match axis conventions before comparing signs.
- [NIST/SEMATECH e-Handbook, confidence intervals for a proportion](https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm) describes score intervals. Tandem computes one per marginal success fraction.
- [Mission assumptions](model.md) and the [experiment guide](experiments.md) describe controller saturation, error sources, power, thermal behavior and seeded trials.

Useful extensions include comparing the greedy scheduler against exhaustive assignment on a tiny case, measuring visibility aliasing at shorter slots and comparing reset timing under several independent fault models. [Share your inputs and results](../CONTRIBUTING.md) so another person can test the same prediction.
