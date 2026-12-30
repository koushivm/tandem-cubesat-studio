"use strict";
// A circular chief defines the rotating frame: x radial, y along track, z orbit normal.
// All lengths are metres and all times are seconds unless the field includes a unit.
const Dynamics = (() => {
  const mu = 3.98600435507e14,
    R = 6371000;
  const norm = (v) => Math.hypot(v[0], v[1], v[2]);
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function orbit(altitudeKm) {
    const r = R + 1000 * altitudeKm;
    const n = Math.sqrt(mu / r ** 3),
      period = (2 * Math.PI) / n;
    const fraction = Math.asin(R / r) / Math.PI;
    return { n, period, fraction };
  }
  // Closed-form HCW transition and integrated constant acceleration over dt.
  // The acceleration input is expressed in the rotating frame and held for one step.
  function transition(n, dt = 1) {
    const q = n * dt,
      c = Math.cos(q),
      s = Math.sin(q),
      u = 2 * Math.sin(q / 2) ** 2;
    const a = s / n,
      b = (2 * u) / n,
      d = 4 * a - 3 * dt,
      h = u / (n * n),
      k = (2 * (q - s)) / (n * n);
    return function propagate(state, control) {
      const [x, y, z, vx, vy, vz] = state,
        [ax, ay, az] = control;
      return [
        (4 - 3 * c) * x + a * vx + b * vy + h * ax + k * ay,
        6 * (s - q) * x + y - b * vx + d * vy - k * ax + (4 * h - 1.5 * dt * dt) * ay,
        c * z + a * vz + h * az,
        3 * n * s * x + c * vx + 2 * s * vy + a * ax + b * ay,
        -6 * n * u * x - 2 * s * vx + (4 * c - 3) * vy - b * ax + d * ay,
        -n * s * z + c * vz + a * az,
      ];
    };
  }
  // A quintic has zero velocity and acceleration at each end.
  function leg(from, to, t, duration) {
    const u = clamp(t / duration, 0, 1),
      f = u ** 3 * (10 + u * (6 * u - 15));
    const v = (30 * u * u * (1 - u) ** 2) / duration;
    const a = (60 * u * (1 - u) * (1 - 2 * u)) / (duration * duration);
    const out = [];
    for (let j = 0; j < 3; j++) {
      const delta = to[j] - from[j];
      out[j] = from[j] + delta * f;
      out[j + 3] = delta * v;
      out[j + 6] = delta * a;
    }
    return out;
  }
  function controller(state, target, n, limit, bias) {
    const [x, , z, vx, vy] = target;
    const feed = [target[6] - 3 * n * n * x - 2 * n * vy, target[7] + 2 * n * vx, target[8] + n * n * z];
    const command = feed.map(
      (u, i) => u + 0.012 * (target[i] - state[i] - bias[i]) + 0.205 * (target[i + 3] - state[i + 3]),
    );
    const ratio = limit / Math.max(norm(command), 1e-15);
    return ratio < 1 ? command.map((v) => v * ratio) : command;
  }
  function random(seed) {
    let x = seed >>> 0;
    return () => {
      x = (Math.imul(1664525, x) + 1013904223) >>> 0;
      return (x + 0.5) / 4294967296;
    };
  }
  function gaussian(seed) {
    const next = random(seed);
    return () => Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
  }
  return { orbit, transition, leg, controller, gaussian, distance, norm, clamp };
})();
if (typeof module === "object") module.exports = Dynamics;
