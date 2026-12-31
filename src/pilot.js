"use strict";
// A short, independent final-approach exercise. The mission history is read only.
const Pilot = (() => {
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const dt = 0.1;
  function begin(result, id = 0, level = "standard") {
    if (![0, 1].includes(id) || !["standard", "drift", "flight"].includes(level))
      throw Error("Invalid training setup");
    const sign = id ? -1 : 1,
      p = result.plan,
      origin = result.history.find((f) => f.craft[id].mode === "Approach");
    const port = T.geometry(p, id).dock;
    if (!origin && level === "flight")
      throw Error("This satellite never entered final approach. Use a practice setup.");
    const vehicle = origin?.craft[id];
    const state = level === "flight" ? vehicle.state.slice() : [0.13, 2 * sign, -0.1, 0, 0, 0];
    if (level === "drift") {
      state[0] = -0.25;
      state[2] = 0.18;
      state[3] = 0.009;
      state[5] = -0.007;
    }
    const fuel = level === "flight" ? Math.max(0, p.budget - vehicle.dv) : 0.26;
    return {
      state,
      port,
      id,
      sign,
      level,
      n: result.orbital.n,
      source: level === "flight" ? origin.t : null,
      limit: p.thrust / 1000 / p.mass,
      initial: fuel,
      fuel,
      tick: 0,
      steady: 0,
      status: "Ready",
      path: [],
      next: D.transition(result.orbital.n, dt),
    };
  }
  function info(v) {
    const [x, y, z, vx, vy, vz] = v.state;
    const gap = y * v.sign - T.limits.port,
      range = D.distance(v.state, v.port),
      speed = Math.hypot(vx, vy, vz);
    const radial = Math.hypot(x, z),
      close = -vy * v.sign;
    return {
      x,
      z,
      gap,
      range,
      speed,
      radial,
      close,
      elapsed: v.tick * dt,
      aligned: range <= T.limits.position && speed <= T.limits.speed,
      stopping: Math.max(0, close) ** 2 / (2 * v.limit),
    };
  }
  function step(v, mode = "auto", cmd = [0, 0, 0]) {
    if (!["Ready", "Flying"].includes(v.status)) return v;
    if (
      !["auto", "manual", "assist", "brake"].includes(mode) ||
      cmd.length !== 3 ||
      !cmd.every((x) => Number.isFinite(x) && Math.abs(x) <= 1)
    )
      throw Error("Invalid control input");
    v.status = "Flying";
    const s = v.state;
    const axes = [cmd[0], cmd[1] * v.sign, cmd[2]];
    const drift = [3 * v.n * v.n * s[0] + 2 * v.n * s[4], -2 * v.n * s[3], -v.n * v.n * s[2]];
    const thrust = axes.map((u, i) => {
      if (mode === "manual") return u * v.limit;
      const error = v.port[i] - s[i];
      const vmax = i === 1 ? 0.038 : 0.021;
      let request = D.clamp(error * 0.16, -vmax, vmax);
      if (mode === "brake") request = 0;
      if (mode === "assist" && (i === 1 || u)) request = u * vmax;
      return (request - s[3 + i]) * 0.95 - drift[i];
    });
    const max = Math.min(v.limit, v.fuel / dt),
      scale = Math.min(1, max / Math.max(1e-12, D.norm(thrust)));
    const actual = thrust.map((a) => a * scale);
    v.state = v.next(s, actual);
    v.tick++;
    v.fuel = Math.max(0, v.fuel - D.norm(actual) * dt);
    const a = info(v);
    v.steady = a.aligned ? v.steady + 1 : 0;
    if (a.gap < -0.02) v.status = "Port crossed";
    else if (a.gap < 0.025 && a.radial > 0.05) v.status = "Off axis";
    else if (a.gap <= 0.025 && a.speed > 0.025) v.status = "Too fast";
    else if (v.steady >= 30) {
      v.status = "Docked";
      v.state = [...v.port, 0, 0, 0];
    } else if (a.range > 4) v.status = "Outside corridor";
    else if (v.fuel < 1e-10) v.status = "Budget spent";
    else if (v.tick >= 1800) v.status = "Timeout";
    v.path.push({
      t_s: v.tick * dt,
      mode,
      input_R: cmd[0],
      input_out: cmd[1],
      input_N: cmd[2],
      ax_m_s2: actual[0],
      ay_m_s2: actual[1],
      az_m_s2: actual[2],
      x_m: a.x,
      z_m: a.z,
      gap_m: a.gap,
      range_m: a.range,
      speed_m_s: a.speed,
      remaining_m_s: v.fuel,
      status: v.status,
    });
    return v;
  }
  return { begin, step, info, dt };
})();
if (typeof module === "object") module.exports = Pilot;
