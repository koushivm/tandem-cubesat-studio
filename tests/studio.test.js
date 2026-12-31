"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/mission"),
  D = require("../src/dynamics"),
  A = require("../src/avionics");
const X = require("../src/analysis"),
  N = require("../src/network"),
  P = require("../src/pilot"),
  B = require("../src/trades");
const p = T.baseline,
  ref = T.simulate(p);
const cmd = (at, action, id = 0) => ({ at, action, id });
const near = (a, b, e = 1e-8) => assert.ok(Math.abs(a - b) < e, a + " vs " + b);
const run = (name, ops = []) => T.simulate({ ...T.presets[name], ops: T.presets[name].ops.concat(ops) });
test("version 1 inputs retain their mission parameters and acquire safe v2 defaults", () => {
  const legacy = { vehicle: "tandem-8u", version: 1, plan: { fault: "none" } };
  for (const [key] of T.fields.slice(0, 17)) legacy.plan[key] = p[key];
  assert.deepEqual(X.parse(JSON.stringify(legacy)), p);
  legacy.plan.ops = [];
  assert.throws(() => X.parse(JSON.stringify(legacy)));
  delete legacy.plan.ops;
  delete legacy.plan.altitude;
  assert.throws(() => X.parse(JSON.stringify(legacy)));
  for (const input of Object.values(T.presets)) assert.deepEqual(X.parse(X.serialize(input)), input);
});
test("commands are validated, copied and stably ordered at the same second", () => {
  const input = [cmd(3, "jam"), cmd(2, "weak"), cmd(3, "restore")];
  const ops = A.validateCommands(input);
  assert.deepEqual(
    ops.map((o) => o.action),
    ["weak", "jam", "restore"],
  );
  input[0].action = "abort";
  assert.equal(ops[1].action, "jam");
  for (const value of [
    null,
    {},
    Array(33).fill(cmd(0, "jam")),
    [cmd(3, "toString")],
    [cmd(3, "jam", 2)],
    [cmd(-1, "weak")],
    [cmd(3601, "hold")],
    [cmd(0.2, "abort")],
    [{ ...cmd(0, "abort"), other: "x" }],
  ])
    assert.throws(() => T.validate({ ...p, ops: value }));
});
test("all permitted formation directions preserve length and opposite ports", () => {
  for (const radial of [-50, 0, 50])
    for (const normal of [-50, 0, 50]) {
      const [a, b] = [0, 1].map((id) => T.geometry({ ...p, radial, normal }, id));
      near(D.distance(a.station, b.station), p.span);
      for (let i = 0; i < 3; i++) near(a.station[i] + b.station[i], 0);
    }
});
test("hardware and angular limits independently prevent capture", () => {
  const v = A.initial(0, p),
    check = (r = 0, s = 0) => A.conditions(v, p, r, s, T.limits).reason;
  assert.equal(check(0.05, 0.025), "");
  assert.equal(check(0.0501), "Position");
  assert.equal(check(0, 0.026), "Speed");
  v.angle = [1.6, 1.6, 0];
  assert.equal(check(), "Alignment");
  v.angle = [0, 0, 0];
  v.rate = [0.23, 0.23, 0];
  assert.equal(check(), "Angular rate");
  v.rate = [0, 0, 0];
  v.flags.jam = true;
  assert.equal(check(), "Latch inhibited");
});
test("clearing a jam after nominal arrival restarts the continuous dwell", () => {
  const fail = run("Jammed collar"),
    ok = run("Jammed collar", [cmd(710, "restore", 1)]);
  assert.equal(fail.summary.craft[1].attempt.reason, "Latch inhibited");
  assert.equal(fail.summary.recovered, 1);
  assert.equal(ok.summary.recovered, 2);
  assert.equal(ok.summary.duration, 715);
  for (let t = 710; t < 715; t++) {
    const nova = ok.history[t].craft[1];
    assert.equal(nova.mode, "Settling");
    assert.equal(nova.dwell, t - 710);
  }
  const interrupted = run("Precision capture", [cmd(655, "jam"), cmd(658, "restore")]);
  assert.equal(interrupted.summary.craft[0].finish, 666);
});
test("delayed and simultaneous latches have correct status at both ports", () => {
  const both = run("Simultaneous return");
  assert.ok(both.history[653].craft.every((v) => v.mode === "Settling"));
  assert.ok(both.history[654].craft.every((v) => v.mode === "Docked" && v.portRange === 0));
  const held = run("Coordinated holds");
  assert.deepEqual(
    held.summary.craft.map((v) => v.delay),
    [30, 30],
  );
  assert.deepEqual(
    held.summary.craft.map((v) => v.finish),
    [680, 735],
  );
  const shortened = run("Stereo survey", [cmd(610, "hold"), cmd(617, "restore")]);
  assert.equal(shortened.summary.craft[0].delay, 7);
});
test("recovery clears preset camera faults but cannot reverse a retreat", () => {
  assert.equal(run("Biased camera").summary.recovered, 1);
  assert.equal(run("Camera recovery").summary.recovered, 2);
  const v = run("Stereo survey", [cmd(500, "abort"), cmd(501, "restore")]).summary.craft[0];
  assert.equal(v.reason, "Operator abort");
  assert.equal(v.finish, 600);
});
test("post-flight commands are distinguished from ignored commands during flight", () => {
  const result = run("Stereo survey", [cmd(660, "abort"), cmd(3600, "hold")]);
  assert.equal(result.summary.ignored, 1);
  assert.equal(result.summary.pending, 1);
  assert.equal(result.summary.recovered, 2);
  assert.equal(B.brief(result).checks.at(-1).ok, false);
});
test("attitude trip blocks capture, another run stabilizes after reset", () => {
  const r = run("Stereo survey", [cmd(632, "wheel")]);
  assert.equal(r.summary.craft[0].attempt.reason, "Alignment");
  const ok = run("Gyro recovery");
  assert.ok(ok.summary.success && ok.summary.craft[0].finish > 656);
  assert.ok(ok.history[650].craft[0].attitude > ok.plan.alignment);
});
test("panel disconnection, thermal trip and battery protection are independent", () => {
  const r = run("Stereo survey", [cmd(1, "shade"), cmd(4, "restore")]);
  assert.equal(r.history[1].craft[0].production, 0);
  assert.equal(r.history[1].craft[1].production, p.solar);
  assert.equal(r.history[4].craft[0].production, p.solar);
  for (const v of run("Thermal limit").summary.craft) assert.equal(v.reason, "Thermal trip");
  for (const v of run("Long eclipse").summary.craft) assert.equal(v.reason, "Battery reserve reached");
});
test("integrated power balances including curtailment at full charge", () => {
  const plan = { ...p, solar: 21, charge: 100, hot: 90 };
  const r = T.simulate(plan);
  for (const [id, v] of r.summary.craft.entries()) {
    assert.ok(v.spilled > 0);
    near(((plan.charge - v.charge) * plan.capacity) / 100 + v.generated, v.spilled + v.used);
    const sum = (k) => r.history.reduce((a, f) => a + f.craft[id][k] / 3600, 0);
    near(sum("production"), v.generated);
    near(sum("watts"), v.used);
  }
});
test("projected orbit, station zenith, antipode and Earth's daily rotation", () => {
  const plan = { ...p, node: 0, anomaly: 0, inclination: 0, latitude: 0, longitude: 0, network: 0 };
  const path = N.orbit(plan),
    site = N.sites(plan)[0],
    pt = path.sample(0);
  const zenith = N.access(pt, site, path.r);
  near(zenith.elevation, 90);
  near(zenith.range, p.altitude);
  near(N.access({ vec: [-1, 0, 0] }, site, path.r).elevation, -90);
  near(path.sample(path.period).lon, (-N.spin * path.period) / N.rad);
  assert.equal(N.sites(p).length, 8);
  assert.equal(N.sites({ ...p, latitude: 48.01 }).length, 9);
  assert.equal(N.downlink(p.mask - 0.001, p), 0);
  near(N.downlink(90, p), p.radio);
});
test("all forecast windows use inclusive start and exclusive end at one-second resolution", () => {
  const path = N.orbit(p),
    sites = N.sites(p),
    windows = N.forecast(p, 6);
  assert.ok(windows.length > 2);
  for (const a of windows) {
    const site = sites.find((s) => s.name === a.station);
    const el = (t) => N.access(path.sample(t), site, path.r).elevation;
    assert.ok(a.start_s >= 0 && a.end_s <= 21600 && a.duration_s === a.end_s - a.start_s);
    assert.ok(el(a.start_s) >= p.mask && el(a.end_s - 1) >= p.mask);
    if (a.start_s) assert.ok(el(a.start_s - 1) < p.mask);
    if (a.end_s < 21600) assert.ok(el(a.end_s) < p.mask);
    near(el(a.peak_s), a.peak_deg);
    let capacity = 0;
    for (let t = a.start_s; t < a.end_s; t++) capacity += N.downlink(el(t), p) / 8;
    near(capacity, a.capacity_MB);
  }
  for (const hours of [0, 0.5, 25]) assert.throws(() => N.forecast(p, hours));
});
test("onboard queue, downlinked bytes and overflow conserve all generated science", () => {
  for (const plan of Object.values(T.presets)) {
    const r = T.simulate(plan),
      net = N.analyze(r),
      s = net.summary;
    near(s.generated, (r.summary.science * plan.payload) / 8);
    for (const f of net.frames) {
      near(f.queue + f.delivered + f.dropped, f.generated);
      assert.ok(f.queue >= -1e-9 && f.queue <= plan.storage && f.rate <= plan.radio);
    }
    near(
      net.totals.reduce((sum, site) => sum + site.MB, 0),
      s.delivered,
    );
    assert.equal(
      net.totals.reduce((sum, site) => sum + site.seconds, 0),
      s.connected,
    );
  }
});
test("capture and data delivery can have different outcomes", () => {
  const good = B.brief(ref),
    overflow = B.brief(run("Recorder overflow")),
    quiet = B.brief(run("No ground contact"));
  near(good.network.delivered, 112.5);
  assert.ok(good.checks.every((c) => c.ok));
  assert.ok(overflow.summary.success && overflow.network.dropped > 270);
  assert.equal(overflow.checks.find((c) => c.name === "Recorder").ok, false);
  assert.equal(quiet.network.connected, 0);
  near(quiet.network.queue, 112.5);
});
test("autopilot docks from both sides in all three training setups without mutating mission state", () => {
  const saved = JSON.stringify(ref.history);
  for (const id of [0, 1])
    for (const setup of ["standard", "drift", "flight"]) {
      const v = P.begin(ref, id, setup);
      while (v.tick < 1800 && ["Ready", "Flying"].includes(v.status)) {
        P.step(v);
        assert.ok(v.fuel >= 0 && v.fuel <= v.initial);
      }
      assert.equal(v.status, "Docked");
      assert.equal(v.steady, 30);
      near(P.info(v).range, 0);
      assert.equal(v.path.length, v.tick);
      P.step(v);
      assert.equal(v.path.length, v.tick);
    }
  assert.equal(JSON.stringify(ref.history), saved);
  assert.throws(() => P.begin(run("Thermal limit"), 0, "flight"));
});
test("manual commands share acceleration authority and preserve closing direction across ports", () => {
  for (const id of [0, 1]) {
    const v = P.begin(ref, id);
    P.step(v, "manual", [1, -1, 1]);
    near(v.initial - v.fuel, v.limit * P.dt);
    assert.ok(P.info(v).close > 0);
    const initial = P.info(v).speed;
    for (let i = 0; i < 15; i++) P.step(v, "brake");
    assert.ok(P.info(v).speed < initial);
    assert.throws(() => P.step(v, "manual", [0, 2, 0]));
  }
});
test("trainer stops a bad approach and enforces timeout and budget", () => {
  for (const [state, expected] of [
    [[0, 0.22, 0, 0, -0.04, 0], "Too fast"],
    [[0.12, 0.22, 0, 0, 0, 0], "Off axis"],
    [[0, 0.16, 0, 0, 0, 0], "Port crossed"],
    [[0, 5, 0, 0, 0, 0], "Outside corridor"],
  ]) {
    const v = P.begin(ref);
    v.state = state;
    P.step(v, "manual");
    assert.equal(v.status, expected);
  }
  const v = P.begin(ref);
  v.tick = 1799;
  P.step(v, "brake");
  assert.equal(v.status, "Timeout");
  const empty = P.begin(ref);
  empty.fuel = 0.00001;
  P.step(empty);
  assert.equal(empty.status, "Budget spent");
});
test("all boundary grids stay distinct, legal and monotonic", () => {
  for (const axis of B.axes)
    for (const n of [3, 5, 7]) {
      const f = T.fields.find((f) => f[0] === axis);
      for (const edge of [f[3], f[4]]) {
        const grid = B.grid({ ...p, [axis]: edge }, axis, axis === "span" ? "thrust" : "span", n);
        assert.equal(new Set(grid.xs).size, n);
        assert.equal(grid.plans.length, n * n);
        for (const q of grid.plans) T.validate(q);
      }
    }
  assert.throws(() => B.grid(p, "mass", "bias"));
  assert.throws(() => B.grid(p, "bias", "bias"));
});
test("paired grids reuse the same seed sequence with no rewards for short failed runs", () => {
  const a = B.evaluate(p, 3),
    b = B.evaluate(T.presets["Thermal limit"], 3);
  assert.equal(a.passed, X.run(p, 3).stats.passed);
  assert.equal(b.passed, 0);
  assert.equal(b.dv, null);
  assert.equal(b.time, null);
  const rows = B.rank([a, b, { ...a, time: a.time + 1 }, { ...a, dv: a.dv - 0.01, time: a.time + 1 }]);
  assert.deepEqual(
    rows.map((r) => r.front),
    [true, false, false, true],
  );
  assert.equal(B.report(rows, "span", "thrust")[1].successful_mean_dv, "");
});
test("all six exercises are solvable and reject shortcuts that remove the fault or change the seed", () => {
  const C = require("../src/challenges");
  const solutions = [
    { ops: [cmd(685, "jam", 1), cmd(710, "restore", 1)] },
    { ops: [cmd(650, "restore", 1)] },
    { solar: 6 },
    { capacity: 6.5 },
    { storage: 128, radio: 60 },
    { inbound: 230, stagger: 20, outbound: 250 },
  ];
  for (const [i, task] of C.tasks.entries()) {
    const base = T.presets[task.scenario],
      solved = { ...base, ...solutions[i] };
    assert.equal(C.grade(i, T.simulate(base)).passed, false);
    assert.equal(C.grade(i, T.simulate(solved)).passed, true, task.title);
    assert.equal(C.grade(i, T.simulate({ ...solved, seed: 43 })).passed, false);
  }
  assert.equal(
    C.grade(0, T.simulate({ ...T.presets["Jammed collar"], ops: [cmd(710, "restore", 1)] })).passed,
    false,
  );
});
test("the README matches every preset's stereo time, captures and end time", () => {
  const lines = require("node:fs")
    .readFileSync(require("node:path").join(__dirname, "..", "README.md"), "utf8")
    .split("\n");
  assert.equal(Object.keys(T.presets).length, 17);
  for (const [name, plan] of Object.entries(T.presets)) {
    const s = T.simulate(plan, { history: false }).summary;
    const time = [Math.floor(s.duration / 60), s.duration % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    const expected = "| " + s.science + " s | " + s.recovered + "/2 | " + time + " |";
    assert.ok(
      lines.some((l) => l.startsWith("| " + name + " |") && l.endsWith(expected)),
      name,
    );
  }
});
