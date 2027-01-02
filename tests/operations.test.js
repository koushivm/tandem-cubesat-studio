"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { spawnSync } = require("node:child_process");
const T = require("../src/mission"),
  F = require("../src/fleet"),
  N = require("../src/network"),
  R = require("../src/recovery"),
  V = require("../src/verification"),
  A = require("../src/avionics"),
  X = require("../src/analysis");
const flight = T.simulate(T.baseline),
  run = F.run(flight),
  jam = T.simulate(T.presets["Jammed collar"]);
const near = (x, y, tol = 1e-8) => assert.ok(Math.abs(x - y) < tol, x + " vs " + y);
test("formation distributes slots and aligns the first carrier to the active flight", () => {
  for (const c of [
    { planes: 1, perPlane: 1 },
    { planes: 3, perPlane: 4 },
    { planes: 4, perPlane: 3 },
  ]) {
    const group = F.formation(flight.plan, c);
    assert.equal(group.length, c.planes * c.perPlane);
    for (let t = 0; t <= 86400; t += 631) {
      assert.deepEqual(group[0].path.sample(t), N.orbit(flight.plan).sample(t));
      const light =
        F.dot(group[0].path.sample(t).vec, F.sun(flight.plan, t)) >=
        -Math.sqrt(1 - (N.R / group[0].path.r) ** 2);
      assert.equal(light, T.sunlight(t, flight.plan, flight.orbital));
      for (const k of group) near(Math.hypot(...k.path.sample(t).vec), 1, 1e-12);
    }
  }
});
test("spherical cap boundary recovers the requested elevation", () => {
  for (const h of [250, 510, 1200])
    for (const a of [5, 10, 40, 80]) {
      const r = N.R + h,
        vec = N.unit(0, F.radius(r, a) / N.rad);
      near(N.access({ vec }, { vec: [1, 0, 0] }, r).elevation, a);
    }
});
test("baseline forecast and single satellite are reproducible", () => {
  const s = run.summary;
  assert.equal(s.completed, 12);
  assert.equal(s.score, 23);
  near(s.relayed, 30);
  assert.equal(F.run(flight, { planes: 1, perPlane: 1 }).summary.completed, 4);
  assert.deepEqual(F.run(flight, {}, false).summary, s);
  assert.equal(F.run(flight, { relay: false }).summary.relayed, 0);
  assert.equal(F.run(flight, { dayOnly: true }).summary.completed, 6);
});
test("every slot conserves data, has at most one user per receiver and enforces relay visibility", () => {
  const sets = [
    run,
    F.run(flight, { planes: 4, perPlane: 3, hours: 24, policy: "delivery", outage: 0, start: 6, length: 60 }),
    F.run(T.simulate(T.presets["Recorder overflow"]), { policy: "nearest" }),
  ];
  for (const r of sets) {
    let output = 0,
      generated = 0;
    const images = new Set(),
      { summary: s, frames, stations } = r;
    for (const [k, f] of frames.entries()) {
      const used = new Set();
      near(f.generated, generated);
      near(f.delivered, output);
      near(f.state.reduce((sum, v) => sum + v.queue, 0) + output, generated + s.initial);
      const t = s.begin + f.t + F.step / 2;
      for (const [i, v] of f.state.entries()) {
        assert.ok(v.charge >= 0 && v.charge <= 100 && v.queue >= -1e-9 && v.queue <= r.plan.storage + 1e-9);
        if (v.mode === "Image") {
          assert.ok(!images.has(v.target));
          images.add(v.target);
          generated += v.mb;
          assert.equal(r.jobs[v.target].captured, f.t + F.step);
          assert.ok(
            N.access(r.craft[i].path.sample(t), r.jobs[v.target], r.craft[i].path.r).elevation >=
              r.o.angle - 1e-9,
          );
        }
        if (v.mode === "Forward") {
          const q = f.state[v.peer];
          assert.equal(q.mode, "Relay");
          assert.equal(q.peer, i);
          assert.equal(q.station, v.station);
          near(q.mb, v.mb);
          const path = r.craft[i].path;
          const a = path.sample(t).vec,
            b = r.craft[v.peer].path.sample(t).vec;
          assert.ok((Math.hypot(...a.map((x, j) => x + b[j])) * path.r) / 2 >= N.R + 10 - 1e-8);
          assert.ok(v.mb <= (8 * F.step) / 8);
        }
        if (["Relay", "Downlink"].includes(v.mode)) {
          assert.ok(!used.has(v.station));
          used.add(v.station);
          output += v.mb;
          assert.ok(!F.blocked(r.o, v.station, f.t));
          const path = r.craft[i].path,
            angle = N.access(path.sample(t), stations[v.station], path.r).elevation;
          assert.ok(angle >= r.plan.mask);
          assert.ok(v.mb <= (N.downlink(angle, r.plan) * F.step) / 8 + 1e-9);
        }
        if (k === frames.length - 1) assert.equal(v.mode, "End");
      }
    }
    near(
      stations.reduce((n, x) => n + x.received, 0),
      s.delivered,
    );
    near(generated + s.initial, s.delivered + s.waiting);
    assert.equal(images.size, s.captured);
    for (const j of r.jobs) if (j.delivered !== null) assert.ok(j.delivered > j.captured);
    assert.ok(r.events.every((v, i) => !i || r.events[i - 1].time_s <= v.time_s));
  }
});
test("outage is half-open and filters all affected receivers", () => {
  const o = { disabled: [3], outage: 1, start: 1, length: 2 };
  for (const t of [0, 59, 60, 179, 180, 181]) {
    assert.equal(F.blocked(o, 1, t), t >= 60 && t < 180);
    assert.ok(F.blocked(o, 3, t));
  }
  const r = F.run(flight, { disabled: run.stations.map((_, i) => i) });
  assert.equal(r.summary.completed, 0);
  near(r.summary.waiting, r.summary.generated);
});
test("inherit recorder backlog, with no new production on an empty target list", () => {
  const sim = T.simulate({ ...T.baseline, radio: 0 }),
    r = F.run(sim, { targets: [] });
  near(r.summary.initial, 112.5);
  near(r.frames[0].state[0].queue, 112.5);
  near(r.summary.waiting, 112.5);
  assert.deepEqual(F.rows(r), []);
});
test("no camera data or insufficient storage cannot earn points", () => {
  for (const p of [{ payload: 0 }, { storage: 1 }]) {
    const s = F.run(T.simulate({ ...T.baseline, ...p })).summary;
    assert.equal(s.captured, 0);
    assert.equal(s.score, 0);
  }
});
test("depleted satellites enter reserve mode and stop imaging", () => {
  const r = F.run(T.simulate({ ...T.baseline, charge: 10, solar: 0, reserve: 20 }));
  assert.ok(r.resources.every((x) => x.safeSeconds === r.summary.duration));
  assert.equal(r.summary.score, 0);
});
test("fleet exchange validates coordinates, station indices, bounds and names", () => {
  const { plan, config } = F.decode(F.encode(run));
  assert.deepEqual(plan, T.baseline);
  assert.deepEqual(config, run.o);
  for (const patch of [
    { planes: 4, perPlane: 4 },
    { hours: 0 },
    { hours: 24.1 },
    { angle: 90 },
    { relay: 1 },
    { policy: "random" },
    { outage: 12 },
    { disabled: [99] },
    { extra: true },
    { targets: [{ name: "=unsafe", lat: 0, lon: 0, priority: 1 }] },
    { targets: [{ name: "Point", lat: 91, lon: 0, priority: 1 }] },
    { targets: Array(25).fill(null) },
  ])
    assert.throws(() => F.validate(patch, 8));
  for (const a of ["null", "{", " ".repeat(65537), X.serialize(plan)]) assert.throws(() => F.decode(a));
});
test("full audit passes all starting scenarios, regardless of mission outcome", () => {
  for (const [name, p] of Object.entries(T.presets)) {
    const a = V.audit(T.simulate(p));
    assert.ok(a.pass, name);
    assert.equal(a.checks.length, 15);
    assert.ok(a.series.every((v, i) => !i || Math.abs(v.order - 4) < 0.1));
  }
});
test("residuals detect perturbed state, charge, thermal history, latch, storage and clock", () => {
  const s = T.simulate(T.baseline),
    net = N.analyze(s);
  s.history[1].craft[0].state[1] += 0.00001;
  s.history[132].craft[1].charge -= 0.1;
  s.history[211].craft[0].temp += 1;
  s.history[215].collecting = false;
  s.history[231].science += 1;
  s.summary.craft[1].attempt.speed = 0.5;
  net.frames[282].queue += 0.03;
  const v = V.audit(s, net);
  assert.equal(v.pass, false);
  for (const label of [
    "RK4 position",
    "Battery",
    "Thermal step",
    "Science gate",
    "Science clock",
    "Data balance",
    "Latch logic",
  ])
    assert.equal(v.checks.find((c) => c.name === label).pass, false, label);
});
test("zero-thrust coasting remains in the motion audit after loss of control", () => {
  for (const name of ["Weak actuator", "Power shortage", "Long eclipse"]) {
    const f = T.simulate(T.presets[name]);
    const t = f.history.findIndex((r) => r.craft.some((v) => v.mode === "Uncontrolled"));
    assert.ok(t >= 0 && t < f.summary.duration, name);
    const id = f.history[t].craft.findIndex((v) => v.mode === "Uncontrolled");
    const expected = V.audit(f);
    assert.ok(expected.pass, name);
    for (const frame of f.history.slice(t + 1)) frame.craft[id].state[0] += 100;
    const changed = V.audit(f);
    const position = changed.checks.find((r) => r.name === "RK4 position");
    assert.equal(changed.pass, false, name);
    assert.equal(position.pass, false);
    assert.equal(position.time_s, t);
    assert.ok(position.value > 99);
    assert.ok(changed.checks.filter((r) => ["Thermal step", "Battery"].includes(r.name)).every((r) => r.pass));
  }
});
test("non-finite capture readings fail the gate and the independent audit", () => {
  for (const key of ["range", "speed", "angle", "rate"]) {
    const m = { range: 0, speed: 0, angle: 0, rate: 0, [key]: NaN };
    const v = { angle: [m.angle, 0, 0], rate: [m.rate, 0, 0], flags: {} };
    assert.ok(A.conditions(v, T.baseline, m.range, m.speed, T.limits).reason, key);
    const f = T.simulate(T.baseline);
    f.summary.craft[0].attempt[key] = NaN;
    const audit = V.audit(f);
    assert.equal(audit.pass, false, key);
    for (const label of ["Finite state", "Latch logic"])
      assert.equal(audit.checks.find((q) => q.name === label).pass, false, label);
  }
  const settled = T.simulate(T.presets["Precision capture"]);
  settled.history[settled.summary.craft[0].finish - 1].craft[0].portRange = NaN;
  assert.equal(V.audit(settled).pass, false);
});
test("no observed latch means not applicable, never an automatic latch pass", () => {
  const v = V.audit(T.simulate(T.presets["Thermal limit"]));
  assert.equal(v.checks.find((c) => c.name === "Latch logic").pass, null);
});
test("a reset before timeout can recover Nova, a late reset cannot undo retreat", () => {
  const a = R.manual(jam, 1, 710),
    b = R.manual(jam, 1, 751);
  assert.ok(a.summary.success);
  assert.equal(a.summary.duration, 715);
  assert.equal(b.summary.success, false);
  assert.throws(() => R.manual(jam, 1, 3601));
});
test("recovery alternatives preserve constraints, faults, seeds and original command list", () => {
  for (const name of [
    "Power shortage",
    "Jammed collar",
    "Thermal limit",
    "Biased camera",
    "Weak actuator",
    "Long eclipse",
  ]) {
    const source = T.simulate(T.presets[name]),
      saved = X.serialize(source.plan),
      rows = R.search(source);
    assert.equal(source.summary.success, false);
    assert.equal(rows[0].summary.success, true, name);
    for (const c of rows) {
      for (const key of ["alignment", "turn", "settle", "reserve", "hot", "dwell", "span", "seed", "fault"])
        assert.equal(c.plan[key], source.plan[key]);
      for (const op of source.plan.ops)
        assert.ok(c.plan.ops.some((v) => v.at === op.at && v.id === op.id && v.action === op.action));
    }
    assert.equal(X.serialize(source.plan), saved);
  }
});
test("matched validation includes gains, losses and ties and excludes the screening seed", () => {
  const a = jam.plan,
    b = R.manual(jam, 1, 710).plan;
  const pairs = [R.pair(a, b, 1), R.pair(b, a, 2), R.pair(a, a, 3), R.pair(b, b, 4)];
  const s = R.summarize(pairs);
  assert.deepEqual([s.wins, s.losses, s.unchanged, s.delta], [1, 1, 2, 0]);
  assert.equal(new Set(R.rows(pairs).map((r) => r.seed)).size, 4);
  assert.ok(pairs.every((r) => r.before.seed !== a.seed));
  assert.throws(() => R.pair(a, b, 0));
  assert.throws(() => R.pair(a, { ...b, seed: 2 }, 1));
  assert.throws(() => R.summarize([]));
});
test("CLI reproduces imported fleet studies, verification results and paired runs", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tandem-studies-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "campaign.json"),
    csv = path.join(dir, "runs.csv");
  fs.writeFileSync(file, F.encode(run));
  const cli = (...args) =>
    spawnSync(process.execPath, [path.resolve(__dirname, "../cli.js"), ...args], { encoding: "utf8" });
  const parsed = (...args) => {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(parsed("--view", "fleet", "--fleet-file", file).summary, run.summary);
  assert.equal(parsed("--view", "verify").verification.pass, true);
  const a = parsed("--preset", "Jammed collar", "--view", "recovery", "--pairs", "3", "--csv", csv);
  assert.equal(a.validation.summary.wins, 3);
  assert.equal(fs.readFileSync(csv, "utf8").trim().split("\n").length, 4);
  for (const args of [
    ["--view", "fleet", "--fleet-file", file, "--hours", "1"],
    ["--view", "report", "--pairs", "3"],
    ["--view", "recovery", "--pairs", "0"],
  ])
    assert.equal(cli(...args).status, 1);
});
test("audit keeps the largest absolute error even if the residual is negative", () => {
  const net = N.analyze(flight);
  net.frames[90].queue += 4;
  net.frames[91].queue -= 0.5;
  const a = V.audit(flight, net).checks.find((c) => c.name === "Data balance");
  assert.equal(a.value, 4);
  assert.equal(a.time_s, 90);
  assert.equal(a.pass, false);
});
test("independent gravity replay preserves the inertial carrier and tracks terminus events", () => {
  const f = T.simulate(T.baseline);
  const a = V.inertialReplay(f, 2),
    b = V.inertialReplay(f, 4);
  for (const [i, g] of a.entries()) {
    assert.equal(g.end_s, f.summary.craft[i].finish - 1);
    assert.equal(g.samples_mm.length, g.end_s + 1);
    assert.equal(g.peak_mm, Math.max(...g.samples_mm));
    near(g.peak_mm, b[i].peak_mm, 0.0002);
    assert.ok(g.peak_mm > 0.01 && g.peak_mm < 0.06);
  }
  assert.throws(() => V.inertialReplay(f, 0));
  const c = V.inertialReplay(T.simulate(T.presets["Wide formation"]));
  assert.ok(c[0].peak_mm > a[0].peak_mm);
});
test("a deputy coincident with the circular carrier stays there without thrust", () => {
  const result = {
    plan: T.baseline,
    summary: { craft: [{ name: "Test", finish: 600, mode: "Coast" }] },
    history: Array.from({ length: 601 }, () => ({
      craft: [{ state: [0, 0, 0, 0, 0, 0], applied: [0, 0, 0] }],
    })),
  };
  const [g] = V.inertialReplay(result);
  assert.ok(g.peak_mm < 0.0003);
});
test("the shared campaign and research guide reproduce the published outcomes", () => {
  const study = require("../study")();
  const example = F.decode(fs.readFileSync(path.join(__dirname, "../docs/coastal-watch.json"), "utf8"));
  assert.deepEqual(example.config, study.network[0].settings);
  assert.deepEqual(example.plan, study.baseline);
  assert.deepEqual(
    study.network.map((x) => [x.summary.completed, x.last_receipt_s]),
    [
      [12, 12640],
      [4, 18450],
      [12, 13090],
      [6, 12640],
      [0, null],
    ],
  );
  assert.equal(study.recovery.validation.wins, 25);
  assert.deepEqual(
    study.recovery.lag.map((r) => r.recovered),
    [2, 2, 2, 1, 1],
  );
  assert.ok(study.verification.every((q) => q.pass));
});
