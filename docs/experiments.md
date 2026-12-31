# Reproducible experiments

These original calibration experiments were rerun in Tandem 2. The defaults preserve the same ten pass counts. See [operations](operations.md) for additional studies. Reported pass counts describe this model and seed sequence. For repeatability, save the active JSON plan and keep the source revision with the CSV.

## A controlled calibration sweep

The question is how sensitive recovery is to a fixed position error that persists throughout a flight.

1. Select **Stereo survey** with seed 42. Open **Stress test**, choose **Calibration sweep** and **100 per setting**, then run the trials.
2. Ten groups share the same 100 seeds. Only the per-axis calibration standard deviation changes. Allow the entire run to finish. A stopped run retains partial results.
3. Select a row to inspect it. The upper summary refers to that row. **CSV** exports all computed rows with their calibration setting, even when the view is filtered.
4. Filter to **Misses only** and click **Replay**. Open the **Review** tab for the full timeline. The browser retains the experiment while you inspect a trial. Selecting a new preset or running an edited plan clears the batch.

![Paired calibration sweep and two failed trials for the 7 mm group](calibration.png)

| Calibration σ per axis | 0 mm | 5 mm | 7 mm | 10 mm | 15 mm | 20 mm | 25 mm | 30 mm | 40 mm | 60 mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Missions meeting both goals out of 100 | 99 | 100 | 98 | 92 | 76 | 54 | 36 | 20 | 2 | 1 |

At 7 mm the simulated success fraction is 0.98. The 95% Wilson interval is approximately 0.930–0.994. At 20 mm the count drops to 54. Position noise and thrust variation still operate at 0 mm. A finite sample and multiple abort criteria mean the curve need not decrease at every step.

To reproduce selected points with the command line, run each from the root directory.

```sh
node cli.js --set bias=7 --runs 100 --csv bias-07.csv
node cli.js --set bias=20 --runs 100 --csv bias-20.csv
node cli.js --set bias=60 --runs 100 --csv bias-60.csv
```

To reproduce every point with the exported module, use the following in the Node REPL.

```js
const T = require("./src/mission");
const X = require("./src/analysis");
console.table(X.settings(T.baseline, true).map(plan => {
  const { passed, lower, upper } = X.run(plan, 100).stats;
  return { sigma_mm: plan.bias, passed, lower, upper };
}));
```

## Replay a missed approach

The two misses at the 7 mm setting occur on trials 85 and 97. For the first one, load the JSON produced below into the browser and inspect Nova at T+11:39.

```sh
node cli.js --set seed=665238 --save trial-85.json --csv trial-85.csv
```

Compare that event to the seeded **Biased camera** scenario. The camera offset takes effect at T+10:15. The vehicle begins its capture window at T+11:45, requests retreat at T+12:30 and ends the retreat at T+14:10. The plot drops when retreat starts because the reference changes to a new path beginning at the current position.

![Mission review for the biased camera, including tracking error and last measured approach range](review.png)

## Interpret the CSV

- A single mission yields two rows per integer timestamp. Time zero is included. Positions and velocities are relative to the carrier in rotating coordinates. The recorded state at a successful capture is post-latch. The review and CLI summary retain the final pre-latch range and speed.
- Batch CSV has one row per trial. `max_calibration_mm` is the larger norm of the two randomly sampled static error vectors. It excludes the additional fault offset. `outcome` records the first reason in vehicle order if both fail. Replay exposes both reasons.
- The browser adds `sigma_mm` to the trial CSV to identify the calibration group. CLI batches use a single setting listed in the JSON plan. Pair the files by seed.
- A higher baseline changes more than the distance traveled when the **Wide formation** preset is used. For an isolated test of span, run `node cli.js --set span=108 --runs 100` with the other defaults unchanged.
