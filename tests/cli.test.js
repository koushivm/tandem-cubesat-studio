const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { spawnSync } = require("node:child_process");
const run = (...args) =>
  spawnSync(process.execPath, [path.join(__dirname, "..", "cli.js"), ...args], { encoding: "utf8" });
test("CLI can round-trip a custom plan without overwriting prior files", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tandem-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const csv = path.join(dir, "trials.csv"),
    file = path.join(dir, "flight.json");
  const a = run("--preset", "Lost contact", "--set", "seed=123", "--save", file);
  assert.equal(a.status, 0);
  assert.equal(JSON.parse(a.stdout).plan.seed, 123);
  const b = run("--plan", file, "--runs", "3", "--csv", csv);
  assert.equal(b.status, 0);
  assert.equal(JSON.parse(b.stdout).summary.n, 3);
  assert.equal(fs.readFileSync(csv, "utf8").trim().split("\n").length, 4);
  assert.equal(run("--save", file).status, 1);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).plan.seed, 123);
});
test("CLI rejects unknown flags, negative counts and invalid overrides", () => {
  for (const args of [
    ["--runs", "-1"],
    ["--scenario", "Any"],
    ["--set", "mass=0"],
    ["--set", "span=unknown"],
    ["--preset", "toString"],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.trim());
  }
});
test("CLI appends timed recovery commands and produces a complete engineering report", () => {
  const r = run("--preset", "Jammed collar", "--command", "710:1:restore", "--view", "report");
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout);
  assert.equal(report.summary.duration, 715);
  assert.equal(report.plan.ops.length, 2);
  assert.equal(report.checks.length, 8);
  assert.ok(report.network.delivered > 112);
});
test("CLI exports per-second station activity, predicted passes and paired design grids", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tandem-v2-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [mode, flags] of [
    ["link", ["--view", "link"]],
    ["passes", ["--view", "passes", "--hours", "2"]],
    ["grid", ["--grid", "span,thrust,3", "--runs", "3"]],
  ]) {
    const out = path.join(dir, mode + ".csv"),
      r = run(...flags, "--csv", out);
    assert.equal(r.status, 0, r.stderr);
    const rows = fs.readFileSync(out, "utf8").trim().split("\n").length - 1;
    const s = JSON.parse(r.stdout).summary;
    if (mode === "link") assert.equal(rows, 706);
    if (mode === "passes") assert.ok(rows > 0 && rows === s.passes);
    if (mode === "grid") {
      assert.equal(s.trials, 27);
      assert.equal(rows, 9);
    }
  }
});
test("CLI rejects ambiguous views, unknown commands and invalid study axes", () => {
  for (const flags of [
    ["--view", "abc"],
    ["--hours", "24"],
    ["--view", "link", "--runs", "100"],
    ["--command", "200:0:nothing"],
    ["--command", "1:2:abort"],
    ["--grid", "bias,bias,7"],
    ["--grid", "bias,thrust,8"],
    ["--set", "ops=0"],
  ]) {
    assert.equal(run(...flags).status, 1);
  }
});
