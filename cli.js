#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const T = require("./src/mission"),
  X = require("./src/analysis");
function main(args) {
  if (args.includes("--help")) {
    console.log(
      "node cli.js [--preset name | --plan file] [--set key=value] [--runs 1..1000] [--csv path] [--save path]",
    );
    console.log(Object.keys(T.presets).join(" | "));
    console.log(JSON.stringify(T.baseline, null, 2));
    console.log("Fault IDs", Object.keys(T.faults).join(", "));
    return;
  }
  let p = T.baseline,
    source = false,
    count = 0,
    csv,
    save;
  const changes = [];
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i],
      v = args[i + 1];
    if (!v || v.startsWith("--")) throw Error("Missing value for " + key);
    if (key === "--plan" || key === "--preset") {
      if (source) throw Error("Choose one input source.");
      source = true;
      if (key === "--plan") p = X.parse(fs.readFileSync(v, "utf8"));
      else if (Object.hasOwn(T.presets, v)) p = T.presets[v];
      else throw Error("Unknown mission preset.");
    } else if (key === "--set") changes.push(v);
    else if (key === "--runs") {
      count = Number(v);
      if (!Number.isInteger(count) || count < 1 || count > 1000) throw Error("Choose 1 to 1000 runs.");
    } else if (key === "--csv") csv = v;
    else if (key === "--save") save = v;
    else throw Error("Unknown option " + key);
  }
  p = { ...p };
  for (const entry of changes) {
    const [key, v, ...extra] = entry.split("=");
    if (!v?.trim() || extra.length || !Object.hasOwn(p, key)) throw Error("Invalid override " + entry);
    p[key] = key === "fault" ? v : Number(v);
  }
  T.validate(p);
  const result = count ? X.run(p, count) : T.simulate(p, { history: Boolean(csv) });
  if (csv) fs.writeFileSync(csv, X.csv(count ? result.rows : X.telemetry(result)), { flag: "wx" });
  if (save) fs.writeFileSync(save, X.serialize(p), { flag: "wx" });
  console.log(JSON.stringify({ plan: p, summary: count ? result.stats : result.summary }, null, 2));
}
try {
  main(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
