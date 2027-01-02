"use strict";
const Recovery = (() => {
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const X = typeof require === "function" ? require("./analysis") : Experiment;
  const B = typeof require === "function" ? require("./trades") : Trades;
  const N = typeof require === "function" ? require("./network") : Network;
  function changes(a, b) {
    const edits = T.fields
      .filter(([key]) => a[key] !== b[key])
      .map(([key, name, unit]) => name + " " + a[key] + " → " + b[key] + " " + unit);
    const pending = a.ops.slice();
    for (const op of b.ops) {
      const i = pending.findIndex((x) => x.action === op.action && x.id === op.id && x.at === op.at);
      if (i < 0) edits.push(T.vehicles[op.id] + " · " + op.action + " at " + op.at + " s");
      else pending.splice(i, 1);
    }
    return edits;
  }
  // Generate alternatives without modifying the input flight or changing a pass criterion.
  function options(source) {
    const p = source.plan,
      list = [],
      seen = new Set();
    const add = (label, patch, kind = "Preflight") => {
      const plan = T.validate({ ...p, ...patch });
      const key = JSON.stringify(plan);
      if (!changes(p, plan).length || seen.has(key)) return;
      seen.add(key);
      list.push({ label, kind, plan });
    };
    const incidents = source.events.filter(
      (e) => e.kind === "warn" && T.vehicles.includes(e.who) && !e.text.includes("ignored"),
    );
    for (const delay of [5, 25, 60]) {
      const extra = incidents
        .map((e) => ({ at: e.t + delay, id: T.vehicles.indexOf(e.who), action: "restore" }))
        .filter(
          (op) =>
            op.at <= 3600 && !p.ops.some((a) => a.id === op.id && a.at === op.at && a.action === "restore"),
        );
      if (extra.length && p.ops.length + extra.length <= 32)
        add("Reset after " + delay + " s", { ops: [...p.ops, ...extra] }, "Command");
    }
    const power = { charge: Math.max(p.charge, 95), capacity: Math.max(p.capacity, 14) };
    const precision = {
      noise: Math.min(p.noise, 2),
      bias: Math.min(p.bias, 2),
      scatter: Math.min(p.scatter, 3),
    };
    const pacing = {
      outbound: Math.min(420, p.outbound + 50),
      inbound: Math.min(420, p.inbound + 60),
      final: Math.min(180, p.final + 30),
    };
    add("Calibrate sensors", precision);
    add("Extend transfers", pacing);
    add("Raise launch reserve", power);
    add("Cool the starting bus", {
      temperature: Math.min(10, p.temperature),
      solar: Math.min(7, p.solar),
      ...power,
    });
    add("Increase control margin", {
      thrust: Math.max(55, p.thrust),
      budget: Math.max(4, p.budget),
      authority: Math.max(0.28, p.authority),
    });
    add("Improve data return", {
      storage: Math.max(2048, p.storage),
      network: 1,
      radio: Math.max(40, p.radio),
    });
    add("Tune approach", {
      ...precision,
      ...pacing,
      thrust: Math.max(50, p.thrust),
      budget: Math.max(4, p.budget),
    });
    if (!list.length) add("Adjust departure", { outbound: p.outbound === 420 ? 419 : 420 });
    if (list[0]?.kind === "Command")
      add("Reset and recalibrate", { ...precision, ...power, ops: list[0].plan.ops }, "Combined");
    return list;
  }
  function evaluate(source, c) {
    const sim = T.simulate(c.plan),
      summary = sim.summary,
      net = N.analyze(sim);
    const checks = B.checks(sim, net),
      passes = checks.filter((r) => r[1]).length;
    return { ...c, summary, passes, checks, network: net.summary, edits: changes(source.plan, c.plan) };
  }
  function rank(rows) {
    return rows
      .slice()
      .sort(
        (a, b) =>
          Number(b.summary.success) - Number(a.summary.success) ||
          b.summary.recovered - a.summary.recovered ||
          b.passes - a.passes ||
          a.edits.length - b.edits.length ||
          a.summary.totalDv - b.summary.totalDv ||
          a.summary.duration - b.summary.duration,
      );
  }
  function search(source) {
    return rank(options(source).map((c) => evaluate(source, c)));
  }
  function manual(source, id, at) {
    return evaluate(source, {
      label: "Manual reset",
      kind: "Command",
      plan: T.validate({ ...source.plan, ops: [...source.plan.ops, { id, at, action: "restore" }] }),
    });
  }
  // Seed zero in the experiment is the case used for screening. Exclude it from paired replay.
  function pair(a, b, index) {
    if (a.seed !== b.seed || !Number.isInteger(index) || index < 1 || index > 1000)
      throw Error("Pair two plans with the same source seed and a trial from 1 to 1000.");
    return { before: X.assess(X.planFor(a, index)), after: X.assess(X.planFor(b, index)) };
  }
  function summarize(pairs) {
    if (!pairs.length || pairs.some((r) => r.before.seed !== r.after.seed))
      throw Error("Expected matched trials.");
    const wins = pairs.filter((r) => r.after.success && !r.before.success).length;
    const losses = pairs.filter((r) => !r.after.success && r.before.success).length;
    const n = pairs.length;
    return {
      n,
      wins,
      losses,
      unchanged: n - wins - losses,
      delta: (wins - losses) / n,
      before: X.summarize(pairs.map((r) => r.before)),
      after: X.summarize(pairs.map((r) => r.after)),
    };
  }
  function rows(pairs) {
    return pairs.map(({ before: a, after: b }) => ({
      seed: a.seed,
      before_success: a.success,
      after_success: b.success,
      before_docked: a.docked,
      after_docked: b.docked,
      before_dv_m_s: a.total_dv_m_s,
      after_dv_m_s: b.total_dv_m_s,
      before_duration_s: a.duration_s,
      after_duration_s: b.duration_s,
      before_outcome: a.outcome,
      after_outcome: b.outcome,
    }));
  }
  return { changes, options, evaluate, rank, search, manual, pair, summarize, rows };
})();
if (typeof module === "object") module.exports = Recovery;
