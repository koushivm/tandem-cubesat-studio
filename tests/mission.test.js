const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/mission"),
  D = require("../src/dynamics"),
  X = require("../src/analysis");
const p = T.baseline,
  preset = (name) => T.simulate(T.presets[name]);
test("station separation equals the baseline in three dimensions", () => {
  const stations = [0, 1].map((i) => T.geometry(p, i).station);
  assert.ok(Math.abs(D.distance(...stations) - p.span) < 1e-10);
  assert.ok(stations[0].every((x, i) => x === -stations[1][i]));
});
test("nominal timeline includes a complete survey and both captures", () => {
  const { summary: s, history: h } = T.simulate(p);
  assert.equal(s.duration, 705);
  assert.equal(s.science, 150);
  assert.equal(s.success, true);
  assert.equal(s.recovered, 2);
  assert.equal(s.craft[0].finish, 650);
  for (const c of s.craft) {
    assert.ok(c.attempt.range <= 0.05 && c.attempt.speed <= 0.025);
    assert.ok(c.attempt.range > 0);
  }
  assert.ok(h.at(-1).craft.every((v) => v.portRange === 0 && v.speed === 0));
});
test("outage pauses only Nova's timeline for 30 s", () => {
  const { history, summary: s } = preset("Lost contact");
  assert.equal(history.filter((f) => f.craft[1].mode === "Hold").length, 30);
  assert.deepEqual(
    s.craft.map((v) => v.delay),
    [0, 30],
  );
  assert.equal(s.success, true);
  assert.equal(s.duration, 735);
});
test("true capture gate rejects biased navigation and initiates retreat", () => {
  const { summary: s } = preset("Biased camera"),
    v = s.craft[1];
  assert.equal(s.recovered, 1);
  assert.equal(v.mode, "Parked");
  assert.equal(v.reason, "Capture window expired");
  assert.equal(v.attempt.t, 750);
  assert.ok(v.attempt.range > 0.11 && v.attempt.range < 0.13);
});
test("weakened thrust misses the approach gate", () => {
  const { summary: s } = preset("Weak actuator");
  assert.equal(s.craft[0].reason, "Gate check failed");
  assert.equal(s.craft[0].attempt, null);
});
test("panel loss triggers both battery reserves before survey completes", () => {
  const { summary: s } = preset("Power shortage");
  assert.ok(s.coverage < 90);
  assert.ok(s.craft.every((v) => v.reason === "Battery reserve reached"));
});
test("an empty maneuver budget leaves no hidden thrust for retreat", () => {
  const { summary: s } = T.simulate({ ...p, budget: 0.1 });
  assert.ok(
    s.craft.every((v) => v.mode === "Uncontrolled" && v.dv <= 0.1 && v.reason === "Δv exhausted"),
  );
});
test("every recorded step respects power, impulse and command bounds", () => {
  for (const plan of Object.values(T.presets)) {
    const r = T.simulate(plan);
    assert.equal(r.history.length, r.summary.duration + 1);
    for (const [i, f] of r.history.entries()) {
      assert.equal(f.t, i);
      assert.ok(f.science <= plan.dwell);
      f.craft.forEach((v, k) => {
        assert.ok(v.state.every(Number.isFinite));
        assert.ok(v.charge >= 0 && v.charge <= 100);
        assert.ok(v.dv <= plan.budget && (!i || v.dv >= r.history[i - 1].craft[k].dv));
        assert.ok(v.effort >= 0 && v.effort <= 100 + 1e-10);
      });
    }
  }
});
test("fast summaries agree with replay on all presets", () => {
  for (const plan of Object.values(T.presets)) {
    const compact = T.simulate(plan, { history: false });
    assert.deepEqual(compact.summary, T.simulate(plan).summary);
    assert.equal(compact.history.length, 0);
  }
});
test("seeded batches reproduce the published 100-trial reference results", () => {
  const a = X.run(p, 100),
    b = X.run(T.presets["Wide formation"], 100);
  assert.equal(a.stats.passed, 98);
  assert.equal(b.stats.passed, 47);
  assert.deepEqual(a.rows[73], X.assess({ ...p, seed: a.rows[73].seed }));
  assert.equal(new Set(a.rows.map((r) => r.seed)).size, 100);
  assert.throws(() => X.run(p, 0));
  assert.throws(() => X.run(p, 1001));
});
test("calibration comparison pairs seeds and changes only the bias scale", () => {
  const grid = X.settings(p, true);
  assert.deepEqual(
    grid.map((c) => c.bias),
    [0, 5, 7, 10, 15, 20, 25, 30, 40, 60],
  );
  for (const plan of grid) {
    assert.deepEqual({ ...X.planFor(plan, 10), bias: p.bias }, X.planFor(p, 10));
  }
  assert.equal(X.settings({ ...p, bias: 10 }, true).length, 9);
});
test("Wilson bounds and nearest-rank percentiles for a small sample", () => {
  const s = X.summarize(
    [1, 2, 3, 4].map((v) => ({ success: v > 2, outcome: "x", total_dv_m_s: v, science_s: 2 })),
  );
  assert.equal(s.p50, 2);
  assert.equal(s.p95, 4);
  assert.ok(Math.abs(s.lower - 0.15004) < 1e-4 && Math.abs(s.upper - 0.84996) < 1e-4);
});
test("versioned import rejects unknown, incomplete or malformed plans", () => {
  assert.deepEqual(X.parse(X.serialize(p)), p);
  for (const invalid of [
    { ...p, mass: 0 },
    { ...p, seed: 42.5 },
    { ...p, seed: "42" },
    { ...p, fault: "constructor" },
    { ...p, extra: 0 },
    {},
    null,
  ])
    assert.throws(() => T.validate(invalid));
  assert.throws(() => X.parse('{"version":2}'));
  assert.throws(() => X.parse(" ".repeat(65537)));
});
test("telemetry export has one header and two rows per timestamp", () => {
  const result = T.simulate(p),
    rows = X.telemetry(result);
  assert.equal(rows.length, 1412);
  assert.equal(X.csv(rows).trim().split("\r\n").length, 1413);
  assert.equal(rows[0].vehicle, "Aster");
  assert.equal(rows.at(-1).mode, "Docked");
  assert.equal(X.csv([{ note: 'a "quote", here' }]), 'note\r\n"a ""quote"", here"\r\n');
});
