"use strict";
// Independent arithmetic for the audit. Do not call the production controller
// or transition from the RK4 implementation.
const Verification = (() => {
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const N = typeof require === "function" ? require("./network") : Network;
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const norm = (a) => Math.hypot(...a);
  function rk4(y, acc, n, h) {
    function derivative([x, , z, vx, vy, vz]) {
      return [vx, vy, vz, 3 * n * n * x + 2 * n * vy + acc[0], -2 * n * vx + acc[1], -n * n * z + acc[2]];
    }
    const at = (k, w) => y.map((a, i) => a + h * w * k[i]);
    const a = derivative(y),
      b = derivative(at(a, 0.5)),
      c = derivative(at(b, 0.5)),
      d = derivative(at(c, 1));
    return y.map((v, i) => v + (h * (a[i] + 2 * b[i] + 2 * c[i] + d[i])) / 6);
  }
  function convergence(n) {
    const state = [30, -15, 6, 0, 0.03, 0.005],
      acc = [0.00002, -0.00001, 0.00001];
    const exact = D.transition(n, 600)(state, acc);
    let previous;
    return [120, 60, 30, 15, 7.5].map((h) => {
      let y = state.slice();
      for (let k = 0; k < 600 / h; k++) y = rk4(y, acc, n, h);
      const error = norm(y.slice(0, 3).map((v, i) => v - exact[i]));
      const row = {
        step_s: h,
        error_m: error,
        order: previous && error ? Math.log2(previous / error) : null,
      };
      previous = error;
      return row;
    });
  }
  // Propagate a separate inertial deputy with central gravity, then subtract
  // the analytical circular carrier. Acceleration commands rotate with LVLH
  // even at the half-steps. No controller feedback is recomputed here.
  function inertialReplay(result, substeps = 2) {
    if (![1, 2, 4, 8].includes(substeps)) throw Error("Choose 1, 2, 4 or 8 gravity substeps.");
    const radius = (6371 + result.plan.altitude) * 1000,
      mu = 3.98600435507e14,
      n = Math.sqrt(mu / radius ** 3);
    const { cos, sin } = Math;
    function advance(y, acc, t, h) {
      function rate([x, y, z, vx, vy, vz], at) {
        const q = mu / (x * x + y * y + z * z) ** 1.5,
          c = cos(n * at),
          s = sin(n * at);
        return [
          vx,
          vy,
          vz,
          -q * x + c * acc[0] - s * acc[1],
          -q * y + s * acc[0] + c * acc[1],
          -q * z + acc[2],
        ];
      }
      const update = (k, d) => y.map((x, j) => x + d * k[j]);
      const a = rate(y, t),
        b = rate(update(a, h / 2), t + h / 2),
        c = rate(update(b, h / 2), t + h / 2),
        d = rate(update(c, h), t + h);
      return y.map((x, j) => x + (h * (a[j] + 2 * b[j] + 2 * c[j] + d[j])) / 6);
    }
    return result.summary.craft.map((v, id) => {
      const [x, y, z, vx, vy, vz] = result.history[0].craft[id].state;
      let state = [radius + x, y, z, vx - n * y, vy + n * (radius + x), vz];
      let peak = 0,
        at = 0,
        square = 0;
      const values = [0];
      const stop = (v.finish ?? result.summary.duration) - (v.mode === "Docked" ? 1 : 0);
      for (let t = 1; t <= stop; t++) {
        const a = result.history[t - 1].craft[id].applied;
        for (let j = 0; j < substeps; j++) state = advance(state, a, t - 1 + j / substeps, 1 / substeps);
        const c = cos(n * t),
          s = sin(n * t),
          ref = result.history[t].craft[id].state;
        const dx = state[0] * c + state[1] * s - radius - ref[0],
          dy = -state[0] * s + state[1] * c - ref[1];
        const mm = 1000 * Math.hypot(dx, dy, state[2] - ref[2]);
        values.push(mm);
        square += mm * mm;
        if (mm > peak) {
          peak = mm;
          at = t;
        }
      }
      return {
        vehicle: v.name,
        end_s: stop,
        peak_mm: peak,
        peak_s: at,
        rms_mm: Math.sqrt(square / values.length),
        samples_mm: values,
      };
    });
  }
  function audit(result, network = N.analyze(result)) {
    const { plan: p, history: H, summary: s, orbital } = result;
    if (!H.length) throw Error("Run the simulation with telemetry to audit it.");
    let science = 0,
      steps = 0,
      latch = 0,
      finite = 0;
    const observations = {};
    function keep(label, error, t, id) {
      const e = Math.abs(error);
      if (!Number.isFinite(e)) {
        finite++;
        return;
      }
      if (!observations[label] || observations[label].error < e) observations[label] = { error: e, t, id };
    }
    const n = Math.sqrt(398600.435507 / (6371 + p.altitude) ** 3);
    for (let k = 0; k < H.length; k++) {
      const f = H[k],
        g = H[k + 1],
        rec = network.frames[k];
      keep("Production", rec.generated - (science * p.payload) / 8, k, -1);
      keep("Data balance", rec.generated - rec.delivered - rec.dropped - rec.queue, k, -1);
      keep("Orbital radius", (norm(rec.vec) - 1) * (6371 + p.altitude), k, -1);
      keep("Science clock", f.science - science, k, -1);
      const relative = f.craft[0].state.slice(0, 3).map((x, i) => x - f.craft[1].state[i]);
      const qualified =
        f.craft.every((v) => v.mode === "Survey" && v.error < 0.5) && Math.abs(norm(relative) - p.span) < 1;
      keep("Science gate", Number(f.collecting !== qualified), k, -1);
      if (qualified && g) science++;
      f.craft.forEach((v, i) => {
        if (![...v.state, ...v.angle, ...v.rate, v.charge, v.temp, v.dv, ...v.applied].every(Number.isFinite))
          finite++;
        const after = g?.craft[i];
        if (!after) return;
        keep("Impulse", after.dv - v.dv - norm(v.applied), k, i);
        // A powerless deputy still propagates under gravity while its bus is off.
        const held = v.mode === "Docked" || v.mode === "Parked";
        const off = held || v.mode === "Uncontrolled";
        const predicted = D.clamp(
          v.charge + (off ? 0 : (v.production - v.watts) / (36 * p.capacity)),
          0,
          100,
        );
        keep("Battery", after.charge - predicted, k, i);
        if (v.mode === "Docked" && after.mode !== "Docked") latch++;
        const temp = v.temp + (off ? 0 : (0.71 * v.watts + 0.9 * v.production - 0.18 * (v.temp + 7)) / 265);
        keep("Thermal step", after.temp - temp, k, i);
        if (held || after.mode === "Docked") return;
        const ref = rk4(v.state, v.applied, n, 1);
        const e = ref.map((value, j) => value - after.state[j]);
        keep("RK4 position", norm(e.slice(0, 3)), k, i);
        keep("RK4 velocity", norm(e.slice(3)), k, i);
        steps++;
      });
    }
    for (const [id, v] of s.craft.entries()) {
      const a = v.attempt;
      // The discrete latch overwrites the state. Test the retained readings as well.
      const readingsFinite = a && [a.range, a.speed, a.angle, a.rate].every(Number.isFinite);
      if (a && !readingsFinite) finite++;
      const first = H.findIndex((f) => f.craft[id].mode === "Docked");
      if (first >= 0 !== (v.mode === "Docked")) latch++;
      if (first < 0) continue;
      if (
        !readingsFinite ||
        a.t !== first ||
        a.reason ||
        a.range > T.limits.position ||
        a.speed > T.limits.speed ||
        a.angle > p.alignment ||
        a.rate > p.turn ||
        H[first].craft[id].lockedOut
      )
        latch++;
      for (let k = first - p.settle; k < first; k++) {
        const u = H[k]?.craft[id];
        if (
          !u ||
          u.mode !== "Settling" ||
          u.lockedOut ||
          ![u.speed, u.portRange, u.attitude, u.spin].every(Number.isFinite) ||
          u.speed > T.limits.speed ||
          u.portRange > T.limits.position ||
          u.attitude > p.alignment ||
          u.spin > p.turn
        )
          latch++;
      }
    }
    const series = convergence(n);
    const checks = [];
    function add(name, value, limit, unit, t = null, id = -1, available = true) {
      checks.push({
        name,
        value: available ? value : null,
        limit,
        unit,
        pass: available ? Number.isFinite(value) && value <= limit : null,
        time_s: t,
        vehicle: T.vehicles[id] || null,
      });
    }
    for (const [label, limit, unit] of [
      ["RK4 position", 1e-8, "m"],
      ["RK4 velocity", 1e-9, "m/s"],
      ["Impulse", 1e-9, "m/s"],
      ["Battery", 1e-8, "% point"],
      ["Thermal step", 1e-8, "°C"],
      ["Science gate", 0, "errors"],
      ["Science clock", 0, "s"],
      ["Production", 1e-7, "MB"],
      ["Data balance", 1e-7, "MB"],
      ["Orbital radius", 1e-8, "km"],
    ]) {
      const o = observations[label];
      add(label, o?.error, limit, unit, o?.t, o?.id, !!o);
    }
    add("Time base", Math.abs(H.length - 1 - s.duration) + H.filter((f, k) => f.t !== k).length, 0, "errors");
    add("Latch logic", latch, 0, "errors", null, -1, s.recovered > 0 || latch > 0);
    add("Finite state", finite, 0, "errors");
    add("Orbital period", Math.abs((2 * Math.PI) / n - orbital.period), 1e-8, "s");
    add("Step refinement", Math.abs(series[3].order - 4), 0.12, "order");
    return {
      pass: checks.every((c) => c.pass !== false),
      checks,
      steps,
      series,
      gravity: inertialReplay(result),
      seed: p.seed,
      samples: H.length,
    };
  }
  return { rk4, convergence, inertialReplay, audit };
})();
if (typeof module === "object") module.exports = Verification;
