"use strict";
// All hardware values describe an illustrative two-deputy mission.
// Relative attitude uses three decoupled small-angle channels in degrees.
const Avionics = (() => {
  const fields = [
    ["radial", "Radial component", "%", -50, 50, 1, 24],
    ["normal", "Normal component", "%", -50, 50, 1, 21],
    ["settle", "Capture dwell", "s", 0, 30, 1, 0],
    ["alignment", "Alignment limit", "°", 0.1, 10, 0.1, 2],
    ["turn", "Angular rate limit", "°/s", 0.01, 3, 0.01, 0.25],
    ["authority", "Angular acceleration", "°/s²", 0.01, 1, 0.01, 0.18],
    ["capacity", "Battery size", "Wh", 1, 60, 0.1, 8],
    ["solar", "Array output", "W", 0, 35, 0.1, 7.6],
    ["temperature", "Initial temperature", "°C", -10, 65, 0.1, 20],
    ["hot", "Thermal trip", "°C", 25, 90, 1, 60],
    ["inclination", "Inclination", "°", 0, 180, 0.1, 51.6],
    ["node", "Ascending node at launch", "°", -180, 180, 0.1, 61],
    ["anomaly", "Initial argument of latitude", "°", 0, 360, 0.1, 355],
    ["latitude", "Station latitude", "°", -90, 90, 0.01, 13.08],
    ["longitude", "Station longitude", "°", -180, 180, 0.01, 80.27],
    ["mask", "Elevation mask", "°", 0, 85, 1, 10],
    ["radio", "Peak downlink", "Mb/s", 0, 200, 0.1, 16],
    ["payload", "Stereo data rate", "Mb/s", 0, 200, 0.1, 6],
    ["storage", "Recorder size", "MB", 1, 8192, 1, 256],
    ["network", "Other stations (0 off, 1 on)", "", 0, 1, 1, 1],
  ];
  const defaults = Object.fromEntries(fields.map(([key, , , , , , def]) => [key, def]));
  const actions = {
    hold: "Hold position for 30 s",
    offset: "Inject camera bias",
    weak: "Reduce thrust to 12%",
    wheel: "Trip attitude control",
    jam: "Jam the latch",
    shade: "Disconnect solar array",
    restore: "Reset faults and release hold",
    abort: "Command retreat",
  };
  const detail = {
    hold: "Freeze the reference at the current position for 30 seconds. Power and control remain active.",
    offset: "Add 120 mm to the radial camera measurement until reset.",
    weak: "Limit effective thrust to 12% of the realized gain until reset.",
    wheel:
      "Inject angular rates and disable stabilization until reset. The angle and rate tests still apply.",
    jam: "Inhibit capture even inside the position and rate limits.",
    shade: "Run on battery power until reset.",
    restore:
      "Clear injected and preset faults from this instant. Reset the hold clock. A retreat already in progress continues.",
    abort: "Start an immediate retreat toward the parking point. A terminal vehicle cannot respond.",
  };
  function validateCommands(ops) {
    if (!Array.isArray(ops) || ops.length > 32) throw Error("A flight supports up to 32 commands.");
    return ops
      .map((o) => {
        if (
          !o ||
          typeof o !== "object" ||
          Array.isArray(o) ||
          Object.keys(o).some((k) => !["at", "id", "action"].includes(k)) ||
          !Number.isInteger(o.at) ||
          o.at < 0 ||
          o.at > 3600 ||
          ![0, 1].includes(o.id) ||
          typeof o.action !== "string" ||
          !Object.hasOwn(actions, o.action)
        )
          throw Error("Invalid command. Use a vehicle, action and integer second from 0 to 3600.");
        return { at: o.at, id: o.id, action: o.action };
      })
      .sort((a, b) => a.at - b.at);
  }
  function initial(id, p) {
    const sign = id ? -1 : 1;
    return {
      angle: [0, 0, 0],
      rate: [0, 0, 0],
      sign,
      override: false,
      flags: {},
      holdUntil: 0,
      qualified: null,
      temperature: p.temperature,
      high: p.temperature,
      cold: p.temperature,
      used: 0,
      generated: 0,
      spilled: 0,
      watts: 0,
      production: 0,
    };
  }
  function apply(v, op, t) {
    const a = op.action;
    if (a === "restore") {
      v.flags = {};
      v.override = true;
      v.holdUntil = 0;
    } else if (a === "hold") v.holdUntil = Math.max(v.holdUntil, t + 30);
    else if (a === "wheel") {
      v.flags.wheel = true;
      v.rate = [0.7, -0.48, 0.4];
    } else if (a !== "abort") v.flags[a] = true;
  }
  function advance(v, p) {
    // Survey pointing is an offset from the fixed docking reference.
    const survey = v.mode === "Survey";
    const sign = v.sign;
    for (let j = 0; j < 3; j++) {
      const target = survey ? [7 * sign, -4, 3 * sign][j] : 0;
      const demand = 0.035 * (target - v.angle[j]) - 0.34 * v.rate[j];
      const a = v.flags.wheel ? 0 : Math.max(-p.authority, Math.min(p.authority, demand));
      v.angle[j] += v.rate[j] + a * 0.5;
      v.rate[j] += a;
    }
    // Lumped thermal capacitance, heat exchange linearized near 20 C.
    const heating = 0.71 * v.watts + 0.9 * v.production;
    const loss = 0.18 * (v.temperature + 7);
    v.temperature += (heating - loss) / 265;
    v.high = Math.max(v.high, v.temperature);
    v.cold = Math.min(v.cold, v.temperature);
    v.used += v.watts / 3600;
    v.generated += v.production / 3600;
    const next = v.charge + ((v.production - v.watts) / 3600 / p.capacity) * 100;
    v.spilled += (Math.max(0, next - 100) * p.capacity) / 100;
    v.charge = Math.min(100, Math.max(0, next));
  }
  function conditions(v, p, range, speed, limits) {
    const angle = Math.hypot(...v.angle),
      rate = Math.hypot(...v.rate);
    if (![range, speed, angle, rate].every(Number.isFinite))
      return { angle, rate, reason: "Invalid capture measurement" };
    const reason =
      range > limits.position
        ? "Position"
        : speed > limits.speed
          ? "Speed"
          : angle > p.alignment
            ? "Alignment"
            : rate > p.turn
              ? "Angular rate"
              : v.flags.jam
                ? "Latch inhibited"
                : "";
    return { angle, rate, reason };
  }
  return { fields, defaults, actions, detail, validateCommands, initial, apply, advance, conditions };
})();
if (typeof module === "object") module.exports = Avionics;
