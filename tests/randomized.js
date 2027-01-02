// Optional wider regression sweep. The LCG makes every failed case reproducible.
"use strict";
const assert = require("node:assert/strict");
const Verification = require("../src/verification");
const T = require("../src/mission"),
  N = require("../src/network"),
  A = require("../src/avionics");
let state = 20261231;
function draw() {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state / 4294967296;
}
const pick = (values) => values[Math.floor(draw() * values.length)];
const count = Number(process.argv[2] ?? 500);
assert.ok(Number.isInteger(count) && count >= 1 && count <= 5000);
let frames = 0,
  latched = 0,
  retreats = 0;
for (let i = 0; i < count; i++) {
  const p = { ...pick(Object.values(T.presets)) };
  for (const [key, , , min, max, step] of T.fields) {
    if (draw() > (i % 2 ? 0.22 : 0.65)) continue;
    const v = min + draw() * (max - min);
    p[key] = pick([min, max, v, v, v, v]);
    if (step === 1) p[key] = Math.round(p[key]);
  }
  p.ops = Array.from({ length: i % 8 }, () => ({
    at: Math.floor(draw() * 1250),
    id: pick([0, 1]),
    action: pick(Object.keys(A.actions)),
  }));
  try {
    const sim = T.simulate(p),
      net = N.analyze(sim),
      s = sim.summary;
    assert.equal(s.duration, sim.history.length - 1);
    const audit = Verification.audit(sim, net);
    assert.ok(audit.pass, JSON.stringify(audit.checks.filter((c) => c.pass === false)));
    assert.ok(audit.gravity.every((g) => Number.isFinite(g.peak_mm)));
    assert.ok(s.coverage >= 0 && s.coverage <= 100);
    for (const [t, f] of sim.history.entries()) {
      frames++;
      const q = net.frames[t];
      assert.ok(Math.abs(q.generated - q.delivered - q.queue - q.dropped) < 1e-6);
      assert.ok(q.queue >= -1e-8 && q.queue <= p.storage);
      for (const v of f.craft) {
        assert.ok(
          v.state
            .concat(v.angle, v.rate, v.temp, v.dv, v.charge, v.effort, v.portRange, v.speed)
            .every(Number.isFinite),
        );
        assert.ok(v.charge >= 0 && v.charge <= 100 && v.dv <= p.budget);
        if (v.mode === "Docked") assert.ok(!v.lockedOut && v.portRange === 0 && v.speed === 0);
      }
    }
    for (const v of s.craft) {
      assert.ok(Number.isInteger(v.finish));
      if (v.mode === "Docked") {
        latched++;
        const a = v.attempt;
        assert.ok(
          !a.reason &&
            a.speed <= T.limits.speed &&
            a.range <= T.limits.position &&
            a.angle <= p.alignment &&
            a.rate <= p.turn,
        );
      } else {
        retreats++;
        assert.ok(v.reason);
      }
    }
  } catch (error) {
    console.error("Failing input", i, JSON.stringify(p));
    throw error;
  }
}
console.log({ count, frames, latched, retreats });
