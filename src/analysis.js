"use strict";
const Experiment = (() => {
  const T = typeof require === "function" ? require("./mission") : Tandem;
  function assess(plan) {
    const s = T.simulate(plan, { history: false }).summary;
    return {
      seed: plan.seed,
      success: s.success,
      docked: s.recovered,
      science_s: s.science,
      duration_s: s.duration,
      total_dv_m_s: s.totalDv,
      lowest_charge_pct: s.minCharge,
      max_calibration_mm: 1000 * Math.max(...s.craft.map((v) => Math.hypot(...v.calibration))),
      max_tracking_error_m: s.peakError,
      outcome: s.success ? "Success" : s.craft.find((v) => v.reason)?.reason || "Survey incomplete",
    };
  }
  function planFor(p, index) {
    return { ...p, seed: 1 + ((p.seed - 1 + index * 7919) % 999999) };
  }
  // Use common random numbers across calibration settings to pair the trials.
  function settings(plan, sweep) {
    T.validate(plan);
    const values = sweep
      ? [...new Set([0, 5, 10, 15, 20, 25, 30, 40, 60, plan.bias])].sort((a, b) => a - b)
      : [plan.bias];
    return values.map((bias) => ({ ...plan, bias }));
  }
  function summarize(rows) {
    if (!rows.length) return null;
    const n = rows.length,
      passed = rows.filter((r) => r.success).length;
    const f = passed / n,
      z = 1.95996398454,
      a = (z * z) / n;
    const center = (f + a / 2) / (1 + a),
      radius = (z / (1 + a)) * Math.sqrt((f * (1 - f) + a / 4) / n);
    const values = rows.map((r) => r.total_dv_m_s).sort((a, b) => a - b);
    const counts = {};
    for (const r of rows) counts[r.outcome] = (counts[r.outcome] || 0) + 1;
    return {
      n,
      passed,
      rate: f,
      lower: Math.max(0, center - radius),
      upper: Math.min(1, center + radius),
      p50: values[Math.ceil(n * 0.5) - 1],
      p95: values[Math.ceil(n * 0.95) - 1],
      counts,
      averageScience: rows.reduce((total, r) => total + r.science_s, 0) / n,
    };
  }
  function run(p, n) {
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw RangeError("Choose 1 to 1000 runs.");
    const rows = Array.from({ length: n }, (_, i) => assess(planFor(p, i)));
    return { rows, stats: summarize(rows) };
  }
  function telemetry(result) {
    return result.history.flatMap((r) =>
      r.craft.map((v, i) => {
        const [x_m, y_m, z_m, vx_m_s, vy_m_s, vz_m_s] = v.state;
        return {
          time_s: r.t,
          vehicle: T.vehicles[i],
          mode: v.mode,
          sunlit: r.light,
          x_m,
          y_m,
          z_m,
          vx_m_s,
          vy_m_s,
          vz_m_s,
          range_to_port_m: v.portRange,
          tracking_error_m: v.error,
          delta_v_m_s: v.dv,
          requested_pct: v.effort,
          battery_pct: v.charge,
          baseline_m: r.separation,
          observation_s: r.science,
          attitude_deg: v.attitude,
          angular_rate_deg_s: v.spin,
          temperature_C: v.temp,
          input_W: v.production,
          load_W: v.watts,
          net_W: v.net,
          draw_Wh: v.powerUsed,
          harvest_Wh: v.powerMade,
          ax_m_s2: v.applied[0],
          ay_m_s2: v.applied[1],
          az_m_s2: v.applied[2],
          dwell_s: v.dwell,
          latch_inhibited: v.lockedOut,
        };
      }),
    );
  }
  function csv(rows) {
    if (!rows.length) return "";
    const keys = Object.keys(rows[0]);
    return (
      [
        keys.join(","),
        ...rows.map((r) =>
          keys
            .map((k) => (typeof r[k] === "string" ? '"' + r[k].replaceAll('"', '""') + '"' : r[k]))
            .join(","),
        ),
      ].join("\r\n") + "\r\n"
    );
  }
  const serialize = (plan) =>
    JSON.stringify({ version: 2, vehicle: "tandem-8u", plan: T.validate(plan) }, null, 2) + "\n";
  function parse(text) {
    if (text.length > 65536) throw Error("Mission files must be under 64 KB.");
    const data = JSON.parse(text);
    if (![1, 2].includes(data?.version) || data.vehicle !== "tandem-8u")
      throw Error("Select a compatible Tandem mission plan.");
    if (data.version === 1) {
      const required = T.fields
        .slice(0, 17)
        .map((f) => f[0])
        .concat("fault");
      if (
        !data.plan ||
        required.some((k) => !Object.hasOwn(data.plan, k)) ||
        Object.keys(data.plan).some((k) => !required.includes(k))
      )
        throw Error("The older plan has a missing or unrecognized field.");
      return T.validate({ ...T.baseline, ...data.plan });
    }
    return T.validate(data.plan);
  }
  return { assess, planFor, settings, summarize, run, telemetry, csv, serialize, parse };
})();
if (typeof module === "object") module.exports = Experiment;
