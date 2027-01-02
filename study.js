"use strict";
// An end-to-end, dependency-free replication run. Redirect stdout to keep the
// full precision output with the source commit used for the experiment.
const T = require("./src/mission");
const F = require("./src/fleet");
const R = require("./src/recovery");
const V = require("./src/verification");

function study() {
  const orbit = T.simulate(T.baseline);
  const strategies = [
    ["Coastal watch", {}],
    ["Solo", { planes: 1, perPlane: 1 }],
    ["Direct", { relay: false }],
    ["Sunlit", { dayOnly: true }],
    ["No receivers", { disabled: Array.from({ length: 8 }, (_, i) => i) }],
  ];
  const network = strategies.map(([label, change]) => {
    const r = F.run(orbit, change, false);
    return {
      label,
      settings: r.o,
      summary: r.summary,
      last_receipt_s: r.summary.lastReceipt,
    };
  });
  const base = T.presets["Jammed collar"],
    patched = R.manual(T.simulate(base), 1, 710).plan;
  const pairs = Array.from({ length: 25 }, (_, i) => R.pair(base, patched, i + 1));
  const verification = Object.entries(T.presets).map(([name, p]) => {
    const flight = T.simulate(p),
      audit = V.audit(flight);
    return {
      name,
      mission_success: flight.summary.success,
      pass: audit.pass,
      steps: audit.steps,
      residuals: audit.checks,
      refinement: audit.series,
      gravity: audit.gravity.map(({ vehicle, end_s, peak_mm, peak_s, rms_mm }) => ({
        vehicle,
        end_s,
        peak_mm,
        peak_s,
        rms_mm,
      })),
    };
  });
  const lag = [5, 25, 60, 65, 66].map((delay) => {
    const { summary } = R.manual(T.simulate(base), 1, 685 + delay);
    return {
      delay_s: delay,
      recovered: summary.recovered,
      mission_success: summary.success,
      end_s: summary.duration,
    };
  });
  return {
    baseline: orbit.plan,
    network,
    recovery: { base, patched, lag, validation: R.summarize(pairs), paired_trials: R.rows(pairs) },
    verification,
  };
}
if (require.main === module) {
  const data = study();
  console.log(JSON.stringify(data, null, 2));
  if (data.verification.some((q) => !q.pass)) process.exitCode = 2;
}
module.exports = study;
