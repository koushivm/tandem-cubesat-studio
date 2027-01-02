"use strict";
const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const S = require("../src/scenario"),
  E = require("../src/scripts"),
  api = require("../connect");
const near = (x, y, t = 1e-7) => assert.ok(Math.abs(x - y) < t, x + " vs " + y);
const s = S.demo(),
  data = S.compute(s),
  p = S.report(data, 0, 0);
test("epoch rotation, UTC rollover and a circular equatorial orbit agree with closed form", () => {
  const a = S.demo();
  a.epoch = "2000-01-01T12:00:00Z";
  near(S.sidereal(a.epoch), 280.46061837);
  assert.equal(S.utc(a, 43200), "2000-01-02T00:00:00.000Z");
  const k = S.satellite("Test", 500, 500, 0, S.sidereal(a.epoch), 0);
  k.model = "Kepler";
  const path = S.orbit(a, k),
    r = S.R + 500;
  for (const t of [0, 87, 1000, 6000, 86400]) {
    const q = path.sample(t),
      theta = (Math.sqrt(S.mu / r ** 3) - S.spin) * t;
    near(q.pos[0], r * Math.cos(theta));
    near(q.pos[1], r * Math.sin(theta));
    near(q.pos[2], 0);
    near(q.vel[1], r * (path.n - S.spin) * Math.cos(theta));
  }
});
test("eccentric Kepler motion preserves energy and angular momentum in the inertial frame", () => {
  const k = { ...S.satellite("Elliptic", 160, 40000, 130, 313, 0), argument_deg: 61, model: "Kepler" },
    a = S.orbit(s, k);
  near(a.sample(0).r, 160 + S.R);
  near(a.sample(a.period / 2).r, S.R + 40000);
  for (let i = 0; i <= 260; i++) {
    const q = a.sample((i * a.period) / 260),
      [x, y, z] = q.pos;
    const vx = q.vel[0] - S.spin * y,
      vy = q.vel[1] + S.spin * x,
      vz = q.vel[2];
    near((vx ** 2 + vy ** 2 + vz ** 2) / 2 - S.mu / q.r, -S.mu / (2 * a.a));
    near(
      Math.hypot(y * vz - z * vy, z * vx - x * vz, x * vy - y * vx),
      Math.sqrt(S.mu * a.a * (1 - a.e * a.e)),
      1e-6,
    );
  }
});
test("J2 rates have the expected signs and Earth-fixed velocity differentiates position", () => {
  assert.ok(data.paths[0].nodeRate < 0 && data.paths[1].nodeRate > 0);
  const k = { ...s.satellites[0], inclination_deg: Math.acos(1 / Math.sqrt(5)) / S.rad };
  near(S.orbit(s, k).apsisRate, 0, 1e-15);
  for (const a of data.paths)
    for (const t of [0, 800, 18100]) {
      const q = a.sample(t);
      q.vel.forEach((v, i) => near(v, (a.sample(t + 0.05).pos[i] - a.sample(t - 0.05).pos[i]) / 0.1, 1e-7));
    }
});
test("overhead geometry, cone boundaries, eclipse and free-space losses use consistent units", () => {
  const k = S.satellite("Test", 500, 500, 0, S.sidereal(s.epoch), 0);
  k.model = "Kepler";
  const a = S.orbit(s, k),
    j = S.ground(S.site("Ground", 0, 0)),
    q = a.sample(0);
  const r = S.observe(s, k, a, j, 0);
  near(r.range_km, 500);
  near(r.elevation_deg, 90);
  near(r.doppler_hz, 0);
  near(r.fspl_db, 32.44778322 + 20 * Math.log10(500 * 2200), 1e-6);
  assert.equal(S.lit(q, [-1, 0, 0]), false);
  assert.equal(S.lit(q, [0, 1, 0]), true);
  for (const kind of ["Target", "Facility"]) {
    const site = { ...j, kind };
    const ang = S.footprint(q, site, k) / S.rad;
    for (const epsilon of [-1, 0, 1]) {
      const other = S.ground({ ...site, lon_deg: ang + epsilon * 0.001 }),
        g = S.geometry(q, other, k);
      if (!epsilon) near(g.margin, 0);
      else assert.equal(g.margin >= 0, epsilon < 0);
    }
  }
});
test("access search refines boundaries, clips endpoints and handles missing and overlapping passes", () => {
  assert.deepEqual(
    S.intervals(120, 10, () => -1),
    [],
  );
  assert.deepEqual(
    S.intervals(120, 10, () => 1),
    [[0, 120]],
  );
  const [[a, b]] = S.intervals(120, 10, (t) => Math.min(t - 12.382, 82.453 - t));
  near(a, 12.382, 0.001);
  near(b, 82.453, 0.001);
  const q = S.coverage(
    [
      [60, 90],
      [10, 50],
      [40, 60],
      [41, 47],
    ].map(([start_s, stop_s]) => ({ start_s, stop_s })),
    110,
  );
  near(q.covered_s, 80);
  near(q.longest_gap_s, 20);
  assert.deepEqual(q.union, [[10, 90]]);
  assert.equal(S.coverage([], 110).longest_gap_s, 110);
});
test("sample cadence does not change access. Doppler sign follows relative motion", () => {
  const other = S.compute({ ...s, step_s: 117 });
  assert.deepEqual(data.windows, other.windows);
  const a = S.report(other, 0, 0);
  assert.equal(a.samples.at(-1).time_s, 21600);
  assert.equal(p.samples.length, 721);
  assert.equal(data.windows.length, 11);
  near(p.pair.covered_s, 450.02289, 0.001);
  near(p.pair.windows[0].peak_deg, 74.44185, 0.0001);
  assert.ok(p.samples[0].doppler_hz > 0 && p.samples[12].doppler_hz < 0);
  assert.ok(data.windows.some((w) => w.margin_at_peak_db < 0));
  for (const pair of data.pairs) {
    const sample = (t) =>
      S.geometry(data.paths[pair.satellite].sample(t), data.sites[pair.site], s.satellites[pair.satellite]);
    for (const w of pair.windows) {
      assert.ok(sample(w.peak_s).margin >= 0);
      if (w.start_s > 0) assert.ok(sample(w.start_s - 0.002).margin < 0);
      if (w.stop_s < data.duration) assert.ok(sample(w.stop_s + 0.002).margin < 0);
    }
  }
});
test("scenario validation rejects invalid dates, duplicate objects, unsupported elements and corrupt curves", () => {
  for (const v of [
    { epoch: "2027-02-29T03:01:02Z" },
    { sites: [] },
    { minutes: 0 },
    { step_s: 4.9 },
    { satellites: [s.satellites[0], s.satellites[0]] },
    { bad: true },
    { sites: [S.site("<tag>")] },
    { satellites: [S.satellite("Oops", 900, 500)] },
  ]) {
    assert.throws(() => S.pack({ ...s, ...v }));
  }
  assert.throws(() => S.pack(s, -1));
  assert.throws(() => S.pack(s, 0, 0, { name: "Curve", unit: "m", values: [NaN] }));
  assert.throws(() => S.pack(s, 0, 0, { name: "Curve", unit: "m", values: Array(721).fill(Infinity) }));
  assert.throws(() => S.documentOf({ type: "Tandem fleet" }));
});
test("flight import preserves the starting Earth-fixed geometry of every preset", () => {
  const N = require("../src/network");
  for (const x of Object.values(require("../src/mission").presets)) {
    const q = S.fromPlan(x),
      u = S.compute(q).paths[0].sample(0);
    const ref = N.orbit(x).sample(0);
    ref.vec.forEach((v, i) => near(v, u.vec[i]));
  }
});
test("session requires a local origin and session key, and rejects stale writes without mutation", async (t) => {
  const { server, url } = await api.start();
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const [base, key] = url.split("#tandem="),
    headers = { "X-Tandem": key, "Content-Type": "application/json" };
  const write = (name, body) => fetch(base + name, { method: "POST", headers, body: JSON.stringify(body) });
  assert.equal((await fetch(base + "state")).status, 401);
  assert.equal(
    (await fetch(base + "state", { headers: { ...headers, Origin: "https://example.org" } })).status,
    403,
  );
  assert.equal((await fetch(base + "other", { headers })).status, 404);
  const raw = await (await fetch(base + "state", { headers })).json();
  const r = await (await write("analyze", raw.document)).json();
  near(r.pair.covered_s, p.pair.covered_s);
  assert.equal((await write("publish", { revision: 0, document: {} })).status, 400);
  assert.equal((await write("publish", raw)).status, 200);
  assert.equal((await write("publish", raw)).status, 409);
  assert.deepEqual(await (await fetch(base + "revision", { headers })).json(), { revision: 1 });
  assert.equal((await write("mission", { preset: "missing" })).status, 400);
});
test("mission endpoint reproduces a corrected docking and follow-on study", () => {
  const out = api.mission({
    preset: "Jammed collar",
    commands: [{ id: 1, at: 710, action: "restore" }],
    fleet: { hours: 2 },
  });
  assert.equal(out.flight.summary.duration, 715);
  assert.equal(out.flight.summary.recovered, 2);
  assert.ok(out.verification.pass);
  assert.equal(out.fleet.summary.duration, 7200);
  assert.equal(out.telemetry.length, 1432);
});
test("script exports have no session data and CLI returns the same selected path", () => {
  const doc = S.pack(),
    r = spawnSync(process.execPath, [path.resolve(__dirname, "../connect.js"), "--run"], {
      input: JSON.stringify(doc),
      encoding: "utf8",
    });
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout).pair, p.pair);
  for (const lang of ["python", "matlab"]) {
    const src = E.generate(lang, doc, p.samples);
    assert.ok(src.includes("299792.458"));
    assert.ok(!src.includes("#tandem="));
  }
});
test("a subsecond sensor pass between ten-second samples is bracketed at several output cadences", () => {
  const q = S.demo();
  q.minutes = 10;
  const craft = {
    ...S.satellite("Narrow", 160, 160, 0, S.sidereal(q.epoch), 0),
    model: "Kepler",
    sensor_deg: 1,
  };
  q.satellites = [craft];
  q.sites = [{ ...S.site("Near zenith", 0, 0.321231231, "Target"), mask_deg: 0 }];
  const omega = Math.sqrt(S.mu / (S.R + 160) ** 3) - S.spin;
  const angle = Math.asin(((S.R + 160) / S.R) * Math.sin(S.rad)) - S.rad;
  for (const step_s of [5, 17, 30, 120]) {
    q.step_s = step_s;
    const r = S.analyze(S.pack(q));
    assert.equal(r.windows.length, 1);
    near(r.windows[0].start_s, (q.sites[0].lon_deg * S.rad - angle) / omega, 0.001);
    near(r.windows[0].stop_s, (q.sites[0].lon_deg * S.rad + angle) / omega, 0.001);
    if (step_s === 5) assert.equal(r.samples[1].access, true);
  }
});
test("short passes at the search edges and gaps between positive samples are refined", () => {
  for (const x of [1, 5, 14, 25, 58]) {
    const y = S.intervals(60, 10, (t) => 0.25 - (t - x) ** 2);
    assert.equal(y.length, 1);
    near(y[0][0], x - 0.5, 0.001);
    near(y[0][1], x + 0.5, 0.001);
    const z = S.intervals(60, 10, (t) => (t - x) ** 2 - 0.25);
    assert.equal(z.length, 2);
    near(z[0][1], x - 0.5, 0.001);
    near(z[1][0], x + 0.5, 0.001);
  }
});
