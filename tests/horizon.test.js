"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const H = require("../src/horizon"),
  N = require("../src/network"),
  T = require("../src/mission");
const p = T.baseline;
const D = require("../src/dynamics");
const near = (a, b, eps = 1e-8) => assert.ok(Math.abs(a - b) <= eps, a + " vs " + b);
test("the Earth camera and ground track agree at nadir through both captures", () => {
  for (const plan of Object.values(T.presets)) {
    for (const t of [0, 230.4, 589, 649.9, 650, 704.97, 705, 4800]) {
      const pos = N.orbit(plan).sample(t),
        o = H.orbitAt(plan, t);
      const ll = H.geographic([1, 0, 0], o);
      near(ll.lon, pos.lon * N.rad);
      near(ll.lat, pos.lat * N.rad);
    }
  }
});
test("the perspective limb is tangent to Earth across framing choices and supported altitudes", () => {
  for (const alt of [250, 510, 1200])
    for (const [frame, ratio] of [
      ["low", 0.68],
      ["orbit", 0.49],
      ["wide", 0.25],
    ]) {
      for (const [w, h] of [
        [375, 390],
        [1280, 610],
        [260, 610],
      ]) {
        const { f, pitch, dip } = H.optics(w, h, alt, frame),
          limb = ((ratio - 0.5) * h) / f;
        near(pitch + Math.atan(limb), dip);
        assert.equal(H.ray(0, limb - 0.001, pitch, alt), null);
        const point = H.ray(0, limb + 0.001, pitch, alt);
        near(Math.hypot(...point), 1);
        assert.ok(point[0] > Math.cos(dip));
      }
    }
});
test("ray hits have unit length and remain on the visible hemisphere", () => {
  for (const alt of [250, 510, 1200]) {
    for (let y = -0.5; y < 0.7; y += 0.031)
      for (let x = -0.9; x <= 0.9; x += 0.037) {
        const q = H.ray(x, y, 0.4, alt);
        if (!q) continue;
        near(Math.hypot(...q), 1);
        assert.ok(q[0] >= N.R / (N.R + alt) - 1e-8);
      }
  }
});
test("Earth-fixed coordinates move through subsecond docking frames and rewind exactly", () => {
  const hit = H.ray(0.1, 0.22, 0.4, p.altitude);
  const at = (t) => H.geographic(hit, H.orbitAt(p, t));
  for (const t of [589, 649.8, 650, 681.6, 704.8]) {
    const a = at(t),
      b = at(t + 0.1);
    assert.ok(Math.hypot(b.lat - a.lat, b.lon - a.lon) > 1e-5);
    assert.deepEqual(at(t), a);
  }
});
test("mission lighting follows the eclipse gate with a continuous twilight", () => {
  const plan = { ...p, phase: 0 };
  const at = (t) => H.palette(H.orbitAt(plan, t), "flight");
  const { period } = H.orbitAt(plan, 0);
  near(at(0).day, 1);
  near(at(period / 2).day, 0);
  near(at(period).day, 1);
  const boundary = period * (0.5 - Math.asin(N.R / (N.R + plan.altitude)) / (2 * Math.PI));
  near(at(boundary).day, 0.5);
  near(at(boundary).amber, 1);
  for (let t = 0; t < period; t += 6)
    assert.equal(at(t).day > 0.5, T.sunlight(t, plan, D.orbit(plan.altitude)));
});
test("rendering choices have no effect on the flight dynamics or eclipse flag", () => {
  const before = JSON.stringify(p);
  const o = H.orbitAt(p, 660);
  assert.equal(H.palette(o, "blue").day, 1);
  assert.equal(H.palette(o, "night").day, 0);
  assert.equal(H.palette(o, "dawn").amber, 1);
  assert.equal(JSON.stringify(p), before);
  assert.ok(T.simulate(p).summary.success);
});
