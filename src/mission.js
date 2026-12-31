"use strict";
const Tandem = (() => {
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const A = typeof require === "function" ? require("./avionics") : Avionics;
  const { norm, distance, clamp, leg } = D;
  const vehicles = ["Aster", "Nova"];
  const limits = {
    port: 0.2,
    gate: 2,
    position: 0.05,
    speed: 0.025,
    timeout: 45,
    retreat: 100,
  };
  const fields = [
    ["altitude", "Chief altitude", "km", 250, 1200, 1],
    ["span", "Survey baseline", "m", 12, 120, 1],
    ["outbound", "Deployment time", "s", 90, 420, 1],
    ["dwell", "Observation time", "s", 30, 600, 1],
    ["inbound", "Return to gate", "s", 100, 420, 1],
    ["stagger", "Return spacing", "s", 0, 180, 1],
    ["final", "Final approach", "s", 45, 180, 1],
    ["mass", "Mass per deputy", "kg", 1, 5, 0.1],
    ["thrust", "Maximum thrust", "mN", 3, 80, 1],
    ["budget", "Δv per deputy", "m/s", 0.1, 6, 0.05],
    ["charge", "Starting charge", "%", 10, 100, 1],
    ["reserve", "Battery reserve", "%", 0, 50, 1],
    ["phase", "Orbit phase", "°", 0, 359, 1],
    ["noise", "Position noise σ", "mm", 0, 40, 1],
    ["bias", "Calibration σ", "mm", 0, 60, 1],
    ["scatter", "Thrust variation σ", "%", 0, 30, 1],
    ["seed", "Run seed", "", 1, 999999, 1],
  ];
  fields.push(...A.fields);
  const baseline = {
    ...A.defaults,
    ops: [],
    altitude: 510,
    span: 56,
    outbound: 210,
    dwell: 150,
    inbound: 200,
    stagger: 55,
    final: 90,
    mass: 2.6,
    thrust: 30,
    budget: 2,
    charge: 83,
    reserve: 20,
    phase: 72,
    noise: 4,
    bias: 7,
    scatter: 6,
    seed: 42,
    fault: "none",
  };
  const faults = {
    none: "No injected fault",
    dropout: "Nova · link outage",
    offset: "Nova · camera offset",
    weak: "Aster · thrust loss",
    shade: "Both · panel failure",
  };
  const presets = {
    "Stereo survey": baseline,
    "Precision capture": { ...baseline, settle: 8, alignment: 0.5, turn: 0.08, bias: 4, stagger: 40 },
    "Gyro recovery": {
      ...baseline,
      settle: 6,
      ops: [
        { id: 0, at: 632, action: "wheel" },
        { id: 0, at: 654, action: "restore" },
      ],
    },
    "Jammed collar": { ...baseline, settle: 5, ops: [{ id: 1, at: 685, action: "jam" }] },
    "Camera recovery": {
      ...baseline,
      settle: 6,
      fault: "offset",
      ops: [{ id: 1, at: 689, action: "restore" }],
    },
    "Simultaneous return": { ...baseline, normal: 0, radial: 0, stagger: 0, settle: 4 },
    "Polar mapping": {
      ...baseline,
      inclination: 97.4,
      anomaly: 54,
      node: 8,
      altitude: 625,
      latitude: 78.2,
      longitude: 15.6,
      dwell: 300,
      span: 65,
      normal: 48,
      storage: 160,
    },
    "Recorder overflow": { ...baseline, storage: 48, payload: 18, radio: 2, network: 0 },
    "Thermal limit": { ...baseline, temperature: 41, hot: 44, solar: 19 },
    "No ground contact": { ...baseline, latitude: -80, longitude: -20, network: 0 },
    "Long eclipse": { ...baseline, phase: 172, capacity: 3, dwell: 420, charge: 52, reserve: 25 },
    "Coordinated holds": {
      ...baseline,
      ops: [
        { id: 0, at: 498, action: "hold" },
        { id: 1, at: 532, action: "hold" },
      ],
    },
    "Lost contact": { ...baseline, fault: "dropout" },
    "Biased camera": { ...baseline, fault: "offset" },
    "Weak actuator": { ...baseline, fault: "weak", span: 78 },
    "Power shortage": { ...baseline, fault: "shade", charge: 26, phase: 170 },
    "Wide formation": {
      ...baseline,
      span: 108,
      outbound: 270,
      inbound: 260,
      dwell: 220,
      thrust: 44,
      bias: 22,
      budget: 2.6,
    },
  };
  function validate(p) {
    if (!p || typeof p !== "object" || Array.isArray(p)) throw TypeError("Expected a mission plan.");
    const keys = fields.map((f) => f[0]).concat("fault", "ops");
    if (Object.keys(p).some((k) => !keys.includes(k))) throw Error("Unknown plan field.");
    for (const [key, name, unit, lo, hi, step] of fields) {
      const v = p[key];
      if (!Number.isFinite(v) || v < lo || v > hi || (step === 1 && !Number.isInteger(v)))
        throw RangeError(
          name +
            " must be " +
            (step === 1 ? "a whole number " : "") +
            "between " +
            lo +
            " and " +
            hi +
            " " +
            unit +
            ".",
        );
    }
    if (typeof p.fault !== "string" || !Object.hasOwn(faults, p.fault)) throw Error("Unknown fault.");
    return { ...p, ops: A.validateCommands(p.ops) };
  }
  function geometry(p, index) {
    const sign = index ? -1 : 1;
    const dock = [0, sign * limits.port, 0],
      gate = [0, sign * limits.gate, 0];
    const half = p.span / 2;
    // Opposed, non-coplanar sampling positions with exactly the requested baseline.
    const station = [
      (p.radial / 100) * half * sign,
      Math.sqrt(1 - (p.radial / 100) ** 2 - (p.normal / 100) ** 2) * half * sign,
      (p.normal / 100) * half * sign,
    ];
    const start = p.outbound + p.dwell + index * p.stagger;
    return {
      dock,
      gate,
      station,
      start,
      gateTime: start + p.inbound,
      capture: start + p.inbound + p.final,
    };
  }
  const stay = (position) => [...position, 0, 0, 0, 0, 0, 0];
  function reference(g, p, t) {
    if (t < p.outbound) return ["Deploy", leg(g.dock, g.station, t, p.outbound)];
    if (t < g.start) return ["Survey", stay(g.station)];
    if (t < g.gateTime) return ["Return", leg(g.station, g.gate, t - g.start, p.inbound)];
    if (t < g.capture) return ["Approach", leg(g.gate, g.dock, t - g.gateTime, p.final)];
    return ["Capture", stay(g.dock)];
  }
  function sunlight(t, p, orbit) {
    const fraction = (p.phase / 360 + t / orbit.period) % 1;
    return Math.abs(fraction - 0.5) >= orbit.fraction / 2;
  }
  function simulate(input, options = {}) {
    const p = validate(input);
    const log = options.history !== false;
    const orbital = D.orbit(p.altitude),
      next = D.transition(orbital.n);
    const history = [],
      events = [];
    const say = (t, who, text, kind = "info") => {
      if (log) events.push({ t, who, text, kind });
    };
    const fleet = vehicles.map((name, id) => {
      const g = geometry(p, id),
        draw = D.gaussian(p.seed + id * 105013);
      const calibration = Array.from({ length: 3 }, () => (draw() * p.bias) / 1000);
      const gain = clamp(1 + (draw() * p.scatter) / 100, 0.4, 1.5);
      return {
        ...A.initial(id, p),
        name,
        id,
        g,
        draw,
        calibration,
        gain,
        state: [...g.dock, 0, 0, 0],
        mode: "",
        dv: 0,
        charge: p.charge,
        low: p.charge,
        delay: 0,
        reason: "",
        error: 0,
        held: false,
        attempt: null,
        finish: null,
        effort: 0,
        limited: 0,
      };
    });
    const maxT =
      fleet[1].g.capture +
      limits.timeout +
      limits.retreat +
      60 +
      30 * p.ops.filter((o) => o.action === "hold").length;
    const maxAccel = p.thrust / 1000 / p.mass;
    let science = 0,
      peakSpan = 0,
      minPair = Infinity,
      peakError = 0,
      lastLight = null;
    function setMode(v, t, mode) {
      if (v.mode === mode) return;
      v.mode = mode;
      say(t, v.name, mode, mode === "Docked" ? "good" : mode === "Hold" ? "warn" : "info");
    }
    function abort(v, t, reason) {
      if (v.reason) return;
      v.reason = reason;
      v.mode = "Retreat";
      v.abortAt = t;
      v.abortFrom = v.state.slice(0, 3);
      say(t, v.name, reason + " · retreat requested", "bad");
    }
    let nextOp = 0,
      ignored = 0;
    for (let t = 0; t <= maxT; t++) {
      while (nextOp < p.ops.length && p.ops[nextOp].at === t) {
        const op = p.ops[nextOp++],
          v = fleet[op.id];
        if (v.finish !== null) {
          ignored++;
          say(t, v.name, "Command ignored · terminal state", "warn");
          continue;
        }
        say(t, v.name, A.actions[op.action], op.action === "restore" ? "good" : "warn");
        A.apply(v, op, t);
        if (op.action === "abort") abort(v, t, "Operator abort");
      }
      const light = sunlight(t, p, orbital);
      if (light !== lastLight) say(t, "Orbit", light ? "Sunlight" : "Eclipse");
      lastLight = light;
      for (const v of fleet) {
        if (v.finish !== null) continue;
        const { id, g, state } = v,
          range = distance(state, g.dock),
          speed = Math.hypot(...state.slice(3));
        const active = v.override ? "none" : p.fault;
        const outage =
          t < v.holdUntil ||
          (active === "dropout" && id === 1 && t >= g.gateTime - 15 && t < g.gateTime + 15);
        if (t === g.start && active === "weak" && !id) say(t, v.name, "Thrust falls to 12%", "warn");
        if (t === g.gateTime && active === "offset" && id)
          say(t, v.name, "Camera shifts by 12 cm", "warn");
        if (t === 0 && active === "shade") say(t, v.name, "Solar panels disconnected", "warn");
        if (v.temperature >= p.hot) abort(v, t, "Thermal trip");
        if (v.charge <= p.reserve) abort(v, t, "Battery reserve reached");
        if (v.dv >= p.budget - 1e-10) abort(v, t, "Δv exhausted");
        if (!v.reason && t > p.outbound + 5 && state[1] * (id ? -1 : 1) < limits.port - 0.02)
          abort(v, t, "Port plane crossed");
        let target;
        if (!v.reason) {
          if (outage) {
            if (!v.held) {
              v.holdPoint = state.slice(0, 3);
              v.heldAt = t;
            }
            v.qualified = null;
            v.held = true;
            v.delay++;
            target = stay(v.holdPoint);
            setMode(v, t, "Hold");
          } else {
            if (v.held) {
              say(t, v.name, "Hold released after " + (t - v.heldAt) + " s", "good");
              v.held = false;
            }
            const local = t - v.delay;
            const [mode, goal] = reference(g, p, local);
            target = goal;
            if (local === g.gateTime && (distance(state, g.gate) > 0.18 || speed > 0.05))
              abort(v, t, "Gate check failed");
            if (!v.reason && mode !== "Capture") setMode(v, t, mode);
            if (!v.reason && local >= g.capture) {
              const check = A.conditions(v, p, range, speed, limits);
              v.attempt = { range, speed, t, ...check };
              if (check.reason) {
                v.qualified = null;
                setMode(v, t, "Capture");
              } else {
                v.qualified ??= t;
                setMode(v, t, p.settle ? "Settling" : "Capture");
              }
              if (v.qualified !== null && t - v.qualified >= p.settle) {
                v.angle = [0, 0, 0];
                v.rate = [0, 0, 0];
                v.watts = 0;
                v.production = 0;
                // Docking is a discrete latch event. Preserve pre-latch errors in attempt.
                v.state = [...g.dock, 0, 0, 0];
                v.finish = t;
                v.error = 0;
                v.effort = 0;
                setMode(v, t, "Docked");
                continue;
              }
              if (local >= g.capture + limits.timeout) abort(v, t, "Capture window expired");
            }
          }
        }
        if (v.reason) {
          const elapsed = t - v.abortAt;
          target = leg(v.abortFrom, [0, id ? -5 : 5, 0], elapsed, limits.retreat);
          if (v.dv >= p.budget - 1e-10 || v.charge <= 0 || elapsed >= limits.retreat) {
            v.finish = t;
            v.watts = 0;
            v.production = 0;
            v.effort = 0;
            const parked = distance(state, [0, id ? -5 : 5, 0]) < 0.25 && speed < 0.05;
            setMode(v, t, parked ? "Parked" : "Uncontrolled");
            continue;
          }
        }
        const sensor = v.calibration.map(
          (b, j) =>
            b +
            (v.draw() * p.noise) / 1000 +
            ((v.flags.offset || (id && active === "offset" && t >= g.gateTime)) && j === 0 ? 0.12 : 0),
        );
        const request = D.controller(state, target, orbital.n, maxAccel, sensor);
        const scale = v.gain * (v.flags.weak || (active === "weak" && !id && t >= g.start) ? 0.12 : 1);
        const actual = norm(request) * scale;
        const applied = Math.min(actual, Math.max(0, p.budget - v.dv));
        v.command = request.map((value) => value * scale * (actual ? applied / actual : 0));
        v.effort = (100 * norm(request)) / maxAccel;
        v.watts = 3.8 + (v.mode === "Survey" ? 3 : 0) + 0.085 * v.effort;
        v.production = light && active !== "shade" && !v.flags.shade ? p.solar : 0;
        v.error = distance(state, target);
        peakError = Math.max(peakError, v.error);
      }
      const separation = distance(fleet[0].state, fleet[1].state);
      peakSpan = Math.max(peakSpan, separation);
      minPair = Math.min(minPair, separation);
      const collecting =
        fleet.every((v) => v.mode === "Survey" && v.error < 0.5) && Math.abs(separation - p.span) < 1;
      if (log)
        history.push({
          t,
          light,
          separation,
          science,
          collecting,
          craft: fleet.map((v) => ({
            mode: v.mode,
            angle: v.angle.slice(),
            rate: v.rate.slice(),
            attitude: Math.hypot(...v.angle),
            spin: Math.hypot(...v.rate),
            temp: v.temperature,
            watts: v.watts,
            production: v.production,
            net: v.production - v.watts,
            powerUsed: v.used,
            powerMade: v.generated,
            lockedOut: !!v.flags.jam,
            dwell: v.mode === "Settling" ? t - v.qualified : v.mode === "Docked" ? p.settle : 0,
            applied: v.finish === null ? v.command.slice() : [0, 0, 0],
            state: v.state.slice(),
            error: v.error,
            dv: v.dv,
            charge: v.charge,
            effort: v.effort,
            portRange: distance(v.state, v.g.dock),
            speed: Math.hypot(...v.state.slice(3)),
          })),
        });
      if (fleet.every((v) => v.finish !== null) || t === maxT) break;
      if (collecting) science++;
      for (const v of fleet) {
        if (v.mode === "Docked") continue;
        if (v.finish !== null && v.mode === "Parked") continue;
        if (v.finish !== null) {
          v.state = next(v.state, [0, 0, 0]);
          continue;
        }
        v.state = next(v.state, v.command);
        v.dv = Math.min(p.budget, v.dv + norm(v.command));
        if (v.effort >= 99.999) v.limited++;
        A.advance(v, p);
        v.low = Math.min(v.low, v.charge);
      }
    }
    const craft = fleet.map(
      ({
        name,
        mode,
        dv,
        low,
        charge,
        finish,
        reason,
        attempt,
        gain,
        limited,
        delay,
        calibration,
        high,
        cold,
        used,
        generated,
        spilled,
      }) => ({
        high,
        cold,
        used,
        generated,
        spilled,
        name,
        mode,
        dv,
        low,
        charge,
        finish,
        reason,
        attempt,
        gain,
        limited,
        delay,
        calibration,
      }),
    );
    const recovered = craft.filter((v) => v.mode === "Docked").length;
    const summary = {
      pending: p.ops.length - nextOp,
      ignored,
      success: recovered === 2 && science >= 0.9 * p.dwell,
      recovered,
      science,
      coverage: (100 * science) / p.dwell,
      peakSpan,
      minPair,
      peakError,
      totalDv: craft[0].dv + craft[1].dv,
      minCharge: Math.min(...craft.map((v) => v.low)),
      duration: Math.max(...craft.map((v) => v.finish ?? maxT)),
      craft,
    };
    return { plan: p, orbital, summary, events, history };
  }
  return {
    simulate,
    fields,
    faults,
    limits,
    baseline,
    presets,
    validate,
    geometry,
    reference,
    sunlight,
    vehicles,
  };
})();
if (typeof module === "object") module.exports = Tandem;
