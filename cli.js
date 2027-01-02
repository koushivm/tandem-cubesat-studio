#!/usr/bin/env node
"use strict";
const fs = require("node:fs"),
  path = require("node:path");
const T = require("./src/mission"),
  X = require("./src/analysis"),
  A = require("./src/avionics"),
  N = require("./src/network"),
  Trades = require("./src/trades"),
  Fleet = require("./src/fleet"),
  Recovery = require("./src/recovery"),
  Verification = require("./src/verification");
function main(args) {
  if (args.includes("--help")) {
    console.log(
      [
        "node cli.js [--preset name | --plan file] [--set key=value] [--command second:vehicle:action]",
        "            [--view flight|link|passes|report|fleet|recovery|verify] [--hours 1..24] [--runs 1..1000]",
        "            [--grid axis,axis,3|5|7] [--csv path] [--save plan.json]",
        "Use 0 for Aster and 1 for Nova. Repeat --command and --set as needed.",
        "Use --runs by itself for stress testing or with --grid for paired design trials.",
        "Report is JSON only. Use --view verify for numerical checks.",
        "With --view fleet, use --fleet-file file.json or --hours 1..24.",
        "With --view recovery, use --pairs 1..1000 to validate the first candidate.",
        Object.keys(T.presets).join(" | "),
        JSON.stringify(T.baseline, null, 2),
        "Fault IDs  " + Object.keys(T.faults).join(", "),
        "Command IDs  " + Object.keys(A.actions).join(", "),
        "Grid axes  " + Trades.axes.join(", "),
      ].join("\n"),
    );
    return;
  }
  let p = T.baseline,
    source = false,
    count = 0,
    csv,
    save,
    hours = 6,
    grid,
    fleetFile,
    pairCount,
    view = "flight";
  const changes = [],
    ops = [],
    seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i],
      v = args[i + 1];
    if (!v || v.startsWith("--")) throw Error("Missing value for " + key);
    if (seen.has(key) && !["--command", "--set"].includes(key)) throw Error("Repeated option " + key);
    seen.add(key);
    if (key === "--plan" || key === "--preset") {
      if (source) throw Error("Choose one input source.");
      source = true;
      if (key === "--plan") p = X.parse(fs.readFileSync(v, "utf8"));
      else if (Object.hasOwn(T.presets, v)) p = T.presets[v];
      else throw Error("Unknown mission preset.");
    } else if (key === "--set") changes.push(v);
    else if (key === "--command") {
      if (!/^\d+:[01]:[a-z]+$/.test(v)) throw Error("Use --command second:vehicle:action");
      const [at, id, action] = v.split(":");
      ops.push({ at: +at, id: +id, action });
    } else if (key === "--runs") {
      count = Number(v);
      if (!Number.isInteger(count) || count < 1 || count > 1000) throw Error("Choose 1 to 1000 runs.");
    } else if (key === "--grid") {
      if (!/^[a-z]+,[a-z]+,[357]$/.test(v)) throw Error("Use --grid span,thrust,5 or two other valid axes.");
      grid = v.split(",");
    } else if (key === "--fleet-file") fleetFile = v;
    else if (key === "--pairs") {
      pairCount = Number(v);
      if (!Number.isInteger(pairCount) || pairCount < 1 || pairCount > 1000)
        throw Error("Use 1 to 1000 matched trials.");
    } else if (key === "--view") view = v;
    else if (key === "--hours") hours = Number(v);
    else if (key === "--csv") csv = v;
    else if (key === "--save") save = v;
    else throw Error("Unknown option " + key);
  }
  if (!["flight", "report", "passes", "link", "verify", "fleet", "recovery"].includes(view))
    throw Error("Unknown view.");
  if (view !== "flight" && (count || grid)) throw Error("Use the flight view for design and batch runs.");
  if (!["passes", "fleet"].includes(view) && seen.has("--hours"))
    throw Error("Use --hours with --view passes or fleet.");
  if (pairCount && view !== "recovery") throw Error("Use --pairs with --view recovery.");
  if (fleetFile && (view !== "fleet" || source || ops.length || changes.length || seen.has("--hours")))
    throw Error("A fleet file includes its own mission and duration. Use only with --view fleet.");
  if (view === "report" && csv) throw Error("Report output is JSON only.");
  if (csv && save && path.resolve(csv) === path.resolve(save))
    throw Error("Use separate files for CSV and plan.");
  for (const output of [csv, save])
    if (output && fs.existsSync(output))
      throw Error("File already exists. Choose another path for " + output);
  p = { ...p, ops: [...p.ops, ...ops] };
  for (const entry of changes) {
    const [key, v, ...extra] = entry.split("=");
    if (!v?.trim() || extra.length || key === "ops" || !Object.hasOwn(p, key))
      throw Error("Invalid override " + entry);
    p[key] = key === "fault" ? v : Number(v);
  }
  p = T.validate(p);
  let summary, rows, output;
  if (view === "verify") {
    const flight = T.simulate(p),
      verification = Verification.audit(flight);
    output = { flight: Trades.brief(flight), verification };
    rows = verification.checks;
    if (!verification.pass) process.exitCode = 2;
  } else if (view === "fleet") {
    const q = fleetFile ? Fleet.decode(fs.readFileSync(fleetFile, "utf8")) : { plan: p, config: { hours } };
    p = q.plan;
    const fleet = Fleet.run(T.simulate(p), q.config, false);
    rows = Fleet.rows(fleet);
    output = {
      plan: p,
      config: fleet.o,
      summary: fleet.summary,
      stations: fleet.stations,
      resources: fleet.resources,
      targets: rows,
    };
  } else if (view === "recovery") {
    const flight = T.simulate(p),
      alternatives = Recovery.search(flight),
      best = alternatives[0];
    output = { plan: p, summary: flight.summary, alternatives };
    if (pairCount) {
      const pairs = Array.from({ length: pairCount }, (_, i) => Recovery.pair(p, best.plan, i + 1));
      rows = Recovery.rows(pairs);
      output.validation = { selected: best.label, summary: Recovery.summarize(pairs), pairs: rows };
    } else
      rows = alternatives.map((a) => ({
        name: a.label,
        kind: a.kind,
        success: a.summary.success,
        locks: a.summary.recovered,
        checks: a.passes,
        dv_m_s: a.summary.totalDv,
        duration_s: a.summary.duration,
      }));
  } else if (grid) {
    const [a, b, n] = grid,
      g = Trades.grid(p, a, b, +n);
    const ranked = Trades.rank(g.plans.map((plan) => Trades.evaluate(plan, count || 3)));
    rows = Trades.report(ranked, a, b);
    summary = {
      axes: [a, b],
      designs: rows.length,
      trials: rows.length * (count || 3),
      front: rows.filter((r) => r.pareto),
    };
  } else if (count) {
    const run = X.run(p, count);
    summary = run.stats;
    rows = run.rows;
  } else if (view === "passes") {
    rows = N.forecast(p, hours);
    summary = { hours, passes: rows.length, windows: rows };
  } else {
    const flight = T.simulate(p, { history: !!csv || view !== "flight" });
    if (view === "report") output = Trades.brief(flight);
    else if (view === "link") {
      const net = N.analyze(flight);
      summary = { ...net.summary, stations: net.totals };
      rows = N.recorder(net);
    } else {
      summary = flight.summary;
      if (csv) rows = X.telemetry(flight);
    }
  }
  if (csv) fs.writeFileSync(csv, X.csv(rows), { flag: "wx" });
  if (save) fs.writeFileSync(save, X.serialize(p), { flag: "wx" });
  console.log(JSON.stringify(output ?? { plan: p, summary }, null, 2));
}
try {
  main(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
