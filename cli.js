#!/usr/bin/env node
"use strict";
const fs = require("node:fs"),
  path = require("node:path");
const T = require("./src/mission"),
  X = require("./src/analysis"),
  A = require("./src/avionics"),
  N = require("./src/network"),
  Trades = require("./src/trades");
function main(args) {
  if (args.includes("--help")) {
    console.log(
      [
        "node cli.js [--preset name | --plan file] [--set key=value] [--command second:vehicle:action]",
        "            [--view flight|link|passes|report] [--hours 1..24] [--runs 1..1000]",
        "            [--grid axis,axis,3|5|7] [--csv path] [--save plan.json]",
        "Use 0 for Aster and 1 for Nova. Repeat --command and --set as needed.",
        "Use --runs by itself for stress testing or with --grid for paired design trials.",
        "The report prints JSON. Other views and trials support --csv.",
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
      if (!/^[a-z]+,[a-z]+,[357]$/.test(v))
        throw Error("Use --grid span,thrust,5 or two other valid axes.");
      grid = v.split(",");
    } else if (key === "--view") view = v;
    else if (key === "--hours") hours = Number(v);
    else if (key === "--csv") csv = v;
    else if (key === "--save") save = v;
    else throw Error("Unknown option " + key);
  }
  if (!["flight", "report", "passes", "link"].includes(view)) throw Error("Unknown view.");
  if (view !== "flight" && (count || grid)) throw Error("Use the flight view for design and batch runs.");
  if (view !== "passes" && seen.has("--hours")) throw Error("Use --hours with --view passes.");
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
  if (grid) {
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
