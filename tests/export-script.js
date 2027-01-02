"use strict";
// Generate the same standalone MATLAB program as the browser for the integration test.
const fs = require("node:fs"),
  S = require("../src/scenario"),
  scripts = require("../src/scripts");
const doc = S.pack();
fs.writeFileSync(process.argv[2], scripts.generate("matlab", doc, S.analyze(doc).samples), { flag: "wx" });
