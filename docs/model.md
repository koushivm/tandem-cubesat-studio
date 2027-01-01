# Model, units and limits

Tandem is a deterministic teaching model for testing mission logic. The physical parameters, thresholds and vehicle names are illustrative. The only inputs are the selected plan and a pseudorandom seed. No recorded trajectories or telemetry are used.

## Coordinate frame and propagation

Kestrel follows a circular Earth orbit. Position is relative to its center in metres. The right-handed rotating frame uses outward radial x, forward along-track y and orbit normal z. Time is in seconds. The circular mean motion is n = √(μ/r³), with μ = 3.98600435507 × 10¹⁴ m³/s² and r = 6,371,000 m plus altitude in metres. One revolution takes 2π/n seconds.

The linear Hill–Clohessy–Wiltshire equations with acceleration in this frame are

```math
\begin{aligned}
\ddot{x} &= 3n^2x + 2n\dot{y} + a_x \\
\ddot{y} &= -2n\dot{x} + a_y \\
\ddot{z} &= -n^2z + a_z .
\end{aligned}
```

[The transition function](../src/dynamics.js) evaluates the closed-form response to a constant control acceleration over a one-second interval. The implementation uses twice the squared sine of the half angle to evaluate one minus cosine. The analytic step is exact for the linear model and held input. The sampled controller, thresholds and event times have one-second resolution.

[Physics tests](../tests/physics.test.js) check the zero-time limit, step composition, free oscillation, a conserved integral, controller saturation and agreement with a separate fourth-order Runge–Kutta integration under nonzero acceleration. These check implementation consistency. They cannot validate the assumed hardware.

## Targets and guidance

Each deputy starts at rest at an assigned port on the y axis, 0.2 m from the carrier center. Aster uses the positive side and Nova the negative side. Their survey targets are opposite ends of a line of length B. The default unit direction toward Aster is (0.24, √(1 − 0.24² − 0.21²), 0.21). The radial and normal fractions are editable. The along-track component preserves unit length. With a positive return spacing the survey phase ends first for Aster. Nova waits an additional return spacing interval.

Each transfer follows the quintic blend 10u³ − 15u⁴ + 6u⁵, with u the fraction of leg time. Reference position, velocity and acceleration are continuous at scheduled leg boundaries. During a hold or retreat, the reference is reset at the current position. The actual velocity remains continuous until latch or idealized parking.

Guidance cancels the HCW drift at the reference state and adds reference acceleration, position error times 0.012 s⁻² and velocity error times 0.205 s⁻¹. Position sensing includes bias and noise. Velocity is assumed exact. The commanded vector is limited by nominal thrust divided by mass, then multiplied by the realized thrust gain and any fault factor. This permits a positive gain error to exceed nominal thrust. The final impulse is capped by remaining Δv. Fleet Δv is the sum of both accumulated acceleration magnitudes integrated over time. It is a comparison metric. No fuel mass is inferred.

## Decision rules

| Event | Condition | Model action |
| --- | --- | --- |
| Collect observations | Both in Survey, each tracking error below 0.5 m, baseline error below 1 m | Count one second for the next interval |
| Approach gate | Within 0.18 m of the assigned ±2 m along-track point, speed at most 0.05 m/s at the scheduled check | Begin final leg, otherwise request retreat |
| Capture | True port distance at most 0.05 m and total relative speed at most 0.025 m/s, angle and rate within limits and latch available for the requested dwell | Save pre-latch readings and set the state to the attached port |
| Capture timeout | Capture remains incomplete 45 local seconds after the first scheduled check | Request retreat |
| Port-plane violation | After deployment plus 5 seconds, signed along-track position falls below 0.18 m | Request retreat |
| Resource threshold | Battery at or below reserve, thermal trip or Δv budget spent | Request retreat if resources permit |
| End of retreat | 100 seconds elapsed, battery empty or maneuver budget spent | Park if within 0.25 m of the assigned ±5 m target with speed below 0.05 m/s, otherwise coast uncontrolled |
| Mission success | Two docked vehicles and at least 90% of the specified observation time | Record a pass |

The decision rules have access to simulated truth. In the biased camera case this represents an independent check on the controller. A real vehicle would need a validated means of measuring the relevant state. No independent sensor hardware is modeled.

## Energy and faults

Each deputy starts with a configurable battery rated at 8 Wh by default. Nominal supply is 7.6 W in sunlight. Demand is 3.8 W plus 3 W in Survey and up to 8.5 W proportional to commanded throttle. A cylindrical shadow at zero solar beta angle gives eclipse fraction asin(R/r)/π centered at 180° of orbital phase. The exterior view uses the same orbital geometry as Ground. Artistic lighting and weather have no effect on the power model. Eclipse phase is an independent scenario setting.

Battery reserve triggers a retreat. Charge can keep falling during that maneuver. Docked and parked states are held, with any continued station-keeping or bus loads omitted. After loss of control, unforced motion continues while the other deputy is active. Charge, tracking error and available impulse accounting stop at the terminal state.

- **Lost contact** pauses Nova's local trajectory clock for 30 seconds beginning 15 seconds before the gate. A local controller holds the entry position.
- **Biased camera** adds 0.12 m of radial measurement error at Nova's gate. It persists through retreat.
- **Weak actuator** scales Aster's realized acceleration by 0.12 beginning at return.
- **Power shortage** disables both arrays throughout the flight.

## Uncertainty and statistics

A seeded 32-bit linear congruential generator and Box–Muller transform generate repeatable Gaussian draws. The two streams start 105013 seed units apart. Each deputy samples a fixed 3D calibration offset with independent axis draws, a constant gain clipped to [0.4, 1.5], and independent position errors for each controlled second. The integer seed of zero-based trial i is 1 + ((seed − 1 + 7919i) mod 999999).

The calibration sweep reuses a seed at the same row index for every setting, so the noise realizations are paired until an early termination changes the length of a run. The reported Wilson bounds are per-setting approximations for a binomial proportion under the input model. They do not account for systematic model error, dependence between paired settings or multiple comparisons. Δv percentiles use nearest rank and include failed runs, which may finish early.

## Attitude and thermal channels

Each vehicle has three independent angular errors in degrees relative to its assigned docking orientation. Survey commands an offset of (±7, −4, ±3) degrees. The other modes command zero. The angular acceleration is 0.035 times the angle error minus 0.34 times the rate, clipped per axis to the configured authority in °/s². Integration holds that acceleration constant for one second. A wheel trip adds drift by setting the angular velocity to (0.7, −0.48, 0.4) °/s and disabling feedback until reset. Large excursions flag a failed tracking exercise. The linear angle model is unsuitable for reconstructing physical tumbling.

The capture gate uses the norms of the relative angles and angular rates. Defaults are 2° and 0.25°/s. Each failed test or hold clears the continuous dwell timer. A valid first check starts the timer at zero. A five-second dwell starting at 710 s can close at 715 s. The attempt record preserves the final measurements before state alignment. Battery, heat and Δv checks run before capture.

Stored energy integrates (array watts minus load watts) divided by 3600 over each simulated second. Charge is clipped to 0–100%. Energy beyond full capacity is counted as spill. The thermal model updates temperature once per second using

```math
T_{k+1} = T_k + [0.71P_{load}+0.90P_{array}-0.18(T_k+7)]/265.
```

The illustrative thermal capacitance is 265 J/K. The coefficients, linearized heat loss against a −7 °C reference and temperature trip are scenario assumptions. There is no radiation geometry, panel attitude coupling or flight hardware calibration.

## Ground, visibility and data flow

The carrier's circular orbit has argument of latitude increasing by nt. The ascending node relative to Greenwich moves west at 2π/86164.1 radians per second. Rotate a unit circle by the inclination and this node to obtain the Earth-fixed position direction. The model uses a spherical Earth with radius R = 6371 km. With carrier radius r and the dot product c of station and spacecraft unit vectors, slant range is √(r² + R² − 2rRc) and elevation is asin((rc − R)/range). The clock starts at an arbitrary launch epoch.

Any site above or on the elevation mask can receive. The highest site gets the whole downlink. At elevation e the available rate is the peak setting times (0.18 + 0.82 sin(e)). Rates below the mask are zero. The 1 Hz forecast reports each station independently on half-open intervals [start, end). Overlapping capacity figures cannot simply be added to estimate delivery.

During each collecting second the carrier accepts payload rate divided by eight megabytes. The radio may transmit newly collected data and any backlog in that same interval. The recorder clips the remaining queue to its capacity and records any excess as lost. Each time sample reports totals up to the beginning of the interval. Generated = sent + queued + lost. Data accounting ends at mission termination, even when a later pass is forecast.

The eight city locations are illustrative. The scenario can use one custom location alone or add it to the preset network. Ground reception is independent of the deputy-control outage fault. The access model omits terrain, atmospheric and radio propagation, scheduling conflicts and modulation details.

The map is made with [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), using the countries layer in the [QGIS world map GeoPackage](https://github.com/qgis/QGIS/blob/master/resources/data/README_world_map.md). The land polygons were merged, simplified with a 0.24° tolerance, filtered to omit small features and rounded to 0.01° in [coast.js](../src/coast.js). Only the background uses this data. Orbit and elevation calculations are independent of the map resolution.

## Exterior Earth camera

The spacecraft and Earth use separate projections. The formation uses an orthographic camera and enlarged meshes so the collars remain legible. The background uses a perspective camera at the chief altitude. The camera faces across the orbit with a small forward component. A gentle bank tied to argument of latitude changes the apparent horizon independently of the spacecraft view.

For each image ray, the renderer solves for the nearer intersection with a sphere of radius 6371 km. The horizon depression angle is acos(R / (R + altitude)). A hit is transformed from the rotating radial, along-track and orbit-normal frame into Earth-fixed latitude and longitude. The transformation uses orbital argument of latitude, inclination and sidereal rotation, just like the Ground map. At nadir the two projections return the same coordinates. The test suite checks that identity and the location of the tangent ray.

The coastline layer comes from the same offline polygons as the globe. Cloud patterns, weather drift, terrain colors, star positions, aurora and night lights are synthetic. In Mission light, a smooth blend around the cylindrical shadow boundary illustrates twilight. Solar input and the Sunlit / Eclipse indicator use the original discrete rule. The other lighting choices override appearance only. The source contains no imagery or observations from a live satellite.

The renderer uses WebGL 2 when available without a major performance caveat. The Canvas 2D fallback precomputes ground intersections and interpolates geographic coordinates over short strips. It also runs if the graphics context is lost. The renderers can differ slightly in sharpness, filtering and atmospheric color. Both consume the same clock. The display is illustrative and unsuitable for camera calibration or navigation.

## Interpretation and omissions

The rendered carrier has two opposing collars. Aster uses port A on the positive along-track side and Nova uses port B on the negative side. Each deputy's graphical center includes the length of its nose and the carrier collar. At a latch the two faces coincide, the retaining jaws turn green and both meshes remain on screen. A small illustrative clearance distinguishes an unlatched approach from contact. A failed approach leaves the jaws open.

The camera magnifies the assembly on approach. The grid measures the local distance scale. Meshes and open clearance are enlarged to keep the interfaces readable, so measuring center-to-center pixels will not reproduce the telemetry. Intermediate display frames interpolate between one-second samples. The contact flag changes only at the recorded latch event. The jaws illustrate the discrete latch decision. No contact forces or mechanical actuation are solved.

When there is room beside the formation, the wide-screen port inset projects the true miss onto the radial–normal plane. Positive axial distance is outward from the assigned port. The ring alone cannot establish capture. The numerical range and velocity checks use all three axes.

The simulation omits differential drag, gravity harmonics, third-body effects, orbit-estimation errors, coupled rigid-body attitude dynamics, plume effects, detailed actuator and thermal models, full radio link budgets, finite-size collision detection, capture dynamics, image quality and mechanical packaging. The stereo time is a geometric proxy. A commanded retreat is not guaranteed to clear obstacles. This project cannot establish vehicle feasibility or support real operations.

## Further reading

- [MIT OpenCourseWare, Astrodynamics, lecture 26](https://ocw.mit.edu/courses/16-346-astrodynamics-fall-2008/e4f0632a9f1c98f7e9b25492e1a30eb1_lec_26.pdf) covers the relative-motion equations.
- [JPL Solar System Dynamics, astrodynamic parameters](https://ssd.jpl.nasa.gov/astro_par.html) lists Earth's gravitational parameter.
- [NASA CubeSat Proximity Operations Demonstration](https://www.nasa.gov/smallspacecraft/cpod-project/) provides real-world mission context. Tandem is an independent educational concept.
