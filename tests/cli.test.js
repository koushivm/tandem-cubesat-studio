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
