# Tandem 2.1 mission exercises

Start with [Tandem.html](../Tandem.html) saved locally. The scenario menu loads a deterministic flight. **Missions** opens snapshots and challenges. Export the active plan before loading another scenario if you want to keep your work.

## Repair a latch in flight

1. Open **Missions → Guided challenges → Free the collar** and press **Start**. The clock opens at T+11:50. Aster is attached to port A. Nova is inside the approach region with its latch inhibited.
2. Open **Review** to inspect the original 45-second timeout. The mission continues to T+14:10. Return to the flight deck.
3. Choose **Command**, select **Nova**, enter mission second **710** and choose **Reset faults and release hold**. Apply the command. Nova now enters **Settling**. Press Play to watch the jaws close after five continuous seconds.
4. Select **Design lab**. The previous run is pinned automatically. Compare the number recovered, fleet Δv and duration. Save the repaired plan under **Missions** or export the plan and report separately.
5. Remove the reset from the command timeline to reproduce the original failure. Restarting the challenge reloads the original scenario. Ending the challenge keeps the current flight.

To reproduce the repair in the terminal, run the following command from the repository root.

```sh
node cli.js --preset "Jammed collar" --command 710:1:restore --view report
```

The command timeline contains up to 32 entries. Each command uses an integer mission second from 0 to 3600, a vehicle index (0 Aster, 1 Nova) and an action. The engine runs commands in insertion order at equal timestamps, before that second's sensor and abort checks. A command after a vehicle stops responding is ignored. An entry later than the entire flight stays pending. The Review window check flags both cases. Mission plan edits keep the absolute command times.

| Action | What changes |
| --- | --- |
| `hold` | Hold the current position for 30 seconds. A subsequent hold extends the release time. |
| `offset` | Add 120 mm to the radial camera reading. |
| `weak` | Reduce the effective thrust gain to 12%. |
| `wheel` | Introduce angular drift and disable angular feedback. |
| `jam` | Inhibit the latch even when every geometric check passes. |
| `shade` | Disable solar input for this deputy. |
| `restore` | Clear injected faults, suppress this deputy's preset fault and release any hold. An initiated retreat continues. |
| `abort` | Request retreat to the assigned parking position. |

## Fly the trainer

![Nova tracking a drifting approach](trainer.png)

The trainer is a separate translation exercise. Choose a satellite and a starting condition. **Use flight at gate** copies the first approach state and remaining Δv from the current run. Some failed scenarios never reach this point. **Offset approach** and **Lateral drift** supply practice states and a 0.26 m/s budget. The second satellite is attached as a visual reference in the exterior and top cameras.

- In **Autopilot**, a velocity controller follows the port. Change cameras to inspect the physical separation.
- In **Assisted**, hold Q to close and E to back away. The controller damps axial speed after release and centers the lateral axes unless you override them.
- In **Manual**, W/S command normal acceleration, A/D command radial acceleration and Q/E command translation toward or away from the port. Release to coast. Space selects sustained braking. Select a steering mode again to resume motion. Touch users can hold the corresponding buttons.
- The reticle shows the lateral plane. Watch axial gap and speed as well. Stay within 50 mm of the port in three dimensions and at or below 25 mm/s for three seconds. Practice failures include excess speed, off-axis entry, crossing the port, exceeding 4 m from the port, spending the budget or reaching 180 seconds.
- Download **Trace CSV** before resetting. It includes the control inputs, applied accelerations and pre-latch measurements every 0.1 seconds. Training has no effect on the main mission.

## Camera and recording

**Flight deck** opens at T+03:50. **Replay docking** starts both return sequences at T+09:49 in the default scenario. Select **Port A** or **Port B** to replay a specific attempt at 1×, then switch to 0.25× or 0.5× for slow motion. These controls also work on a failed attempt, where the jaws stay open. After a clip stops you can press Play to continue or scrub to another instant.

Open **Earth** below either exterior camera. The settings are shared for this session. The camera dialog pauses playback so you can compare settings at one instant.

- **Mission light** follows eclipse phase. **Blue daylight**, **Sunrise** and **Aurora night** are artistic alternatives. **Deep space** removes the Earth. Turn off clouds to see the underlying coastline.
- **Stationary** freezes the background at its current orbital time. **Follow orbit** restores synchronization. The app starts in Stationary if the browser requests reduced motion.
- Choose **Performance** for a smaller Canvas 2D background or **High detail** for a larger rendering budget. The spacecraft and their port labels keep the display resolution.
- Open **Expand** before recording for a larger composition. **Clean view** removes the grid, tags, precision inset, scale and guides. Green locking jaws stay visible. Select the same control again to restore the instruments.
- **Save frame** downloads the active canvas. **Record** uses the browser's local canvas stream, without screen capture, microphone or webcam. Start the simulation first. Press Stop to save WebM or MP4 according to browser support. Changing workspaces, entering the reticle or reaching 90 seconds ends the recording. Use PNG if video recording is unavailable. HTML controls and telemetry outside the canvas are excluded.

Training starts on the exterior view. For a practice state the orbital clock begins at the selected vehicle's planned gate time. **Use flight at gate** starts at the actual approach timestamp, including prior holds. Pausing the exercise freezes both its vehicle and its sky.

## Recover the payload

![Ground track, station access and delivery](ground.png)

The nominal survey generates 150 × 6 / 8 = 112.5 MB. Open **Ground** and use **Peak** on a forecast row to inspect a pass. Drag to rotate, switch to the flat map and select **Mission time** to return to the flight cursor. **Follow** recenters the globe.

In **Recorder overflow**, both satellites return but valuable science is discarded. Check the recorder trace in **Systems**. Revisit **Mission plan**, change the peak downlink to 60 Mb/s and recorder size to 128 MB, and rerun. At seed 42 this delivers all 337.5 MB. A high link rate only helps when a receiver is in view.

```sh
node cli.js --preset "Recorder overflow" --view link --csv original.csv
node cli.js --preset "Recorder overflow" --set storage=128 --set radio=60 --view link --csv revised.csv
```

Forecast rows describe geometric visibility over the selected horizon. Only the recorded flight has actual simulated data generation, queueing and delivery. See [the model](model.md) for station selection, eclipse assumptions and time conventions.

## Choose between designs

![Two-variable design study with one selectable cell per candidate](design.png)

Choose **Wide formation**, then **Design lab**. Use survey baseline and calibration σ as the two axes. Run a 5 × 5 study with 10 trials per cell. The study pairs the same seed sequence across all grid cells. Select different results in the metric menu to compare reliability, Δv, time and survey duration.

The axes use distinct integer values near the active plan, shifting the grid inside the supported limits as necessary. Stars identify non-dominated cells among those with a successful trial. Another design dominates a cell if it is at least as good in all four objectives and strictly better in one. Higher success and survey time are desirable, as are lower Δv and elapsed time. Only successful trials contribute to the latter three means. A dash indicates no successful trial. A small number of trials can give wide confidence intervals.

Export the grid before applying a candidate, which loads a single run at the plan's initial seed. Check the selected design with a larger stress test and review engineering checks separately. Ground delivery is independent of the paired study's success criterion.

```sh
node cli.js --preset "Wide formation" --grid span,bias,5 --runs 10 --csv study.csv
```

## Complete all six challenges

Each challenge preserves its seed and locks the grading criteria to the stated input changes. The editor remains available for exploration. An unintended change appears in the challenge panel. The browser stores completed challenges separately from saved plans when local storage is available.

| Exercise | Allowed change | Additional objective |
| --- | --- | --- |
| Free the collar | One additional reset for Nova | Keep the jam and reset at 705–735 s |
| Correct the camera | One reset for Nova | Reset at 625–715 s, finish by 730 s |
| Protect the bus | Solar output | Keep both vehicles below 44 °C and at or above 80% charge |
| Ride out the eclipse | Battery size | Stay above 26% charge with at most 7 Wh |
| Bring every byte home | Recorder and downlink | Deliver 337.5 MB with at most 128 MB and 60 Mb/s |
| Race the return clock | Deployment, return, spacing and final approach times | Keep all 220 survey seconds and finish by 810 s |

Every challenge also requires both ports locked and at least 90% of the requested stereo time. Local snapshots depend on the browser and file location. Exported JSON plans are portable and contain the seed, settings, fault and command timeline. The richer JSON report includes mission results and engineering checks. Use the plan file to rerun an experiment.
