"use strict";
const Trades = (() => {
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const X = typeof require === "function" ? require("./analysis") : Experiment;
  const N = typeof require === "function" ? require("./network") : Network;
  const axes = [
    "span",
    "thrust",
    "outbound",
    "inbound",
    "stagger",
    "final",
    "dwell",
    "bias",
    "charge",
    "settle",
  ];
  function grid(p, a, b, n = 5) {
    T.validate(p);
    if (!axes.includes(a) || !axes.includes(b) || a === b || ![3, 5, 7].includes(n))
      throw Error("Choose two distinct variables and a valid grid size.");
    const values = (k) => {
      const [, , , lo, hi] = T.fields.find((f) => f[0] === k);
      const step = Math.min(
        Math.floor((hi - lo) / (n - 1)),
        Math.max(1, Math.round(Math.max(p[k], (hi - lo) * 0.15) * 0.15)),
      );
      const start = Math.min(
        hi - (n - 1) * step,
        Math.max(lo, Math.round(p[k]) - step * Math.floor(n / 2)),
      );
      return Array.from({ length: n }, (_, i) => start + step * i);
    };
    const xs = values(a),
      ys = values(b);
    const plans = ys.flatMap((y) => xs.map((x) => ({ ...p, [a]: x, [b]: y })));
    return { a, b, xs, ys, plans };
  }
  function evaluate(plan, runs) {
    const { stats, rows } = X.run(plan, runs);
    const winners = rows.filter((r) => r.success);
    const mean = (key) =>
      winners.length ? winners.reduce((s, r) => s + r[key], 0) / winners.length : null;
    return {
      plan,
      n: runs,
      passed: stats.passed,
      rate: stats.rate,
      lower: stats.lower,
      upper: stats.upper,
      dv: mean("total_dv_m_s"),
      time: mean("duration_s"),
      science: mean("science_s"),
      front: false,
    };
  }
  function rank(rows) {
    // Maximize the success fraction and observing time. Minimize resource cost
    // and duration on successful trials, so early failures do not look cheap.
    for (const a of rows) {
      a.front =
        !!a.passed &&
        !rows.some(
          (b) =>
            b.passed &&
            b.rate >= a.rate &&
            b.science >= a.science &&
            b.time <= a.time &&
            b.dv <= a.dv &&
            (b.rate > a.rate || b.science > a.science || b.time < a.time || b.dv < a.dv),
        );
    }
    return rows;
  }
  function report(rows, a, b) {
    return rows.map((r) => ({
      [a]: r.plan[a],
      [b]: r.plan[b],
      trials: r.n,
      passed: r.passed,
      success: r.rate,
      lower95: r.lower,
      upper95: r.upper,
      successful_mean_dv: r.dv ?? "",
      successful_mean_s: r.time ?? "",
      successful_mean_science_s: r.science ?? "",
      pareto: r.front,
    }));
  }
  function checks(result, network = N.analyze(result)) {
    const s = result.summary,
      p = result.plan,
      n = network.summary;
    const m = Math.min(...s.craft.map((v) => p.budget - v.dv));
    return [
      ["Capture", s.recovered === 2, s.recovered + " of 2 latched"],
      ["Stereo time", s.coverage >= 90, s.science + " of " + p.dwell + " s"],
      ["Reserve", s.minCharge > p.reserve, s.minCharge.toFixed(1) + "% minimum"],
      ["Maneuver margin", m > 0.000001, m.toFixed(3) + " m/s left"],
      [
        "Thermal margin",
        s.craft.every((v) => v.high < p.hot),
        Math.max(...s.craft.map((v) => v.high)).toFixed(1) + " °C peak",
      ],
      ["Recorder", n.dropped < 1e-8, n.dropped.toFixed(2) + " MB lost"],
      [
        "Delivery",
        n.generated > 0 && n.delivered >= 0.9 * n.generated,
        n.delivered.toFixed(1) + " of " + n.generated.toFixed(1) + " MB",
      ],
      [
        "Command window",
        !s.pending && !s.ignored,
        s.pending + " outside flight · " + s.ignored + " ignored",
      ],
    ];
  }
  function brief(result) {
    const net = N.analyze(result);
    return {
      version: 2,
      plan: result.plan,
      summary: result.summary,
      network: net.summary,
      stations: net.totals,
      checks: checks(result, net).map(([name, ok, detail]) => ({ name, ok, detail })),
      events: result.events,
    };
  }
  return { axes, grid, evaluate, rank, report, brief, checks };
})();
if (typeof module === "object") module.exports = Trades;
