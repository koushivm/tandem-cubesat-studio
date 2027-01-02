"use strict";
// A deterministic follow-on experiment. Each slot represents the half-open
// interval [t,t+10). Look angles and illumination are evaluated at its midpoint.
const Fleet = (() => {
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const N = typeof require === "function" ? require("./network") : Network;
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const step = 10,
    rad = Math.PI / 180,
    { sin, cos } = Math;
  const themes = {
    "Coastal watch": [
      ["Chennai", 13.08, 80.27, 3],
      ["Mumbai", 18.96, 72.83, 2],
      ["Jakarta", -6.2, 106.85, 3],
      ["Osaka", 34.69, 135.5, 2],
      ["Sydney", -33.87, 151.21, 1],
      ["Manila", 14.6, 120.98, 2],
      ["Cape Town", -33.93, 18.42, 1],
      ["Lima", -12.05, -77.04, 2],
      ["Rio", -22.91, -43.18, 1],
      ["Miami", 25.76, -80.19, 3],
      ["Mombasa", -4.04, 39.67, 2],
      ["Lisbon", 38.72, -9.14, 1],
    ],
    "River deltas": [
      ["Cauvery", 10.83, 79.81, 2],
      ["Ganges", 21.9, 89.3, 3],
      ["Mekong", 9.63, 106.26, 3],
      ["Nile", 31.25, 31.1, 2],
      ["Niger", 4.9, 6.18, 2],
      ["Amazon", -0.23, -50.2, 3],
      ["Mississippi", 29.1, -89.3, 3],
      ["Yangtze", 31.46, 121.98, 2],
      ["Indus", 24.1, 67.42, 1],
    ],
    "Polar ice": [
      ["Ross shelf", -80, 177, 3],
      ["Larsen shelf", -67, -62, 3],
      ["Svalbard", 78.2, 15.6, 2],
      ["Baffin Bay", 73, -65, 1],
      ["Fram Strait", 79, -5, 3],
      ["Weddell Sea", -73, -40, 2],
      ["Iceland", 65, -18, 1],
      ["Greenland", 72, -39, 2],
    ],
    "Pacific response": [
      ["Hilo", 19.72, -155.08, 3],
      ["Tahiti", -17.65, -149.42, 1],
      ["Suva", -18.14, 178.44, 2],
      ["Guam", 13.45, 144.78, 3],
      ["Sendai", 38.27, 140.87, 3],
      ["Auckland", -36.85, 174.76, 1],
      ["Port Vila", -17.73, 168.32, 3],
      ["Samoa", -13.83, -171.75, 2],
    ],
  };
  const points = (name) => themes[name].map(([name, lat, lon, priority]) => ({ name, lat, lon, priority }));
  const defaults = () => ({
    hours: 6,
    planes: 3,
    perPlane: 2,
    angle: 10,
    dayOnly: false,
    relay: true,
    policy: "priority",
    disabled: [],
    outage: -1,
    start: 30,
    length: 60,
    targets: points("Coastal watch"),
  });
  const coord = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  const integer = (v, min, max) => Number.isInteger(v) && coord(v, min, max);
  function validate(raw, stations) {
    const initial = defaults();
    if (
      !raw ||
      typeof raw !== "object" ||
      Array.isArray(raw) ||
      Object.keys(raw).some((k) => !Object.hasOwn(initial, k))
    )
      throw Error("Invalid fleet configuration.");
    const o = { ...initial, ...raw };
    if (!integer(o.planes, 1, 4) || !integer(o.perPlane, 1, 4) || o.perPlane * o.planes > 12)
      throw Error("Choose up to 12 satellites in one to four planes.");
    if (
      !integer(o.hours, 1, 24) ||
      !integer(o.angle, 5, 80) ||
      !["priority", "delivery", "nearest"].includes(o.policy) ||
      typeof o.dayOnly !== "boolean" ||
      typeof o.relay !== "boolean"
    )
      throw Error("Check the horizon, look angle and scheduling policy.");
    if (
      !Array.isArray(o.disabled) ||
      o.disabled.length > stations ||
      !o.disabled.every((x) => integer(x, 0, stations - 1)) ||
      !integer(o.outage, -1, stations - 1) ||
      !integer(o.start, 0, 1439) ||
      !integer(o.length, 1, 1440)
    )
      throw Error("Check station selection and outage times.");
    if (!Array.isArray(o.targets) || o.targets.length > 24) throw Error("Choose up to 24 targets.");
    o.targets = o.targets.map((t) => {
      if (
        !t ||
        typeof t.name !== "string" ||
        !/^[\p{L}\p{N}][\p{L}\p{N} .'_-]{0,31}$/u.test(t.name) ||
        !coord(t.lat, -90, 90) ||
        !coord(t.lon, -180, 180) ||
        !integer(t.priority, 1, 3)
      )
        throw Error("Check target name, coordinates and priority.");
      return { name: t.name, lat: t.lat, lon: t.lon, priority: t.priority };
    });
    o.disabled = [...new Set(o.disabled)];
    return o;
  }
  function formation(plan, o) {
    return Array.from({ length: o.planes * o.perPlane }, (_, i) => {
      const plane = Math.floor(i / o.perPlane),
        slot = i % o.perPlane;
      const node = plan.node + (360 * plane) / o.planes;
      const anomaly = plan.anomaly + (360 * (slot + plane / o.planes)) / o.perPlane;
      return {
        plane,
        id: i,
        name: "K" + String(i + 1).padStart(2, "0"),
        node,
        anomaly,
        path: N.orbit({ ...plan, node, anomaly }),
      };
    });
  }
  // The source phase fixes the direction of a common Sun in inertial space.
  function sun(plan, missionSeconds) {
    const u = (plan.anomaly - plan.phase) * rad,
      i = plan.inclination * rad,
      a = plan.node * rad - N.spin * missionSeconds;
    return [
      cos(u) * cos(a) - sin(u) * cos(i) * sin(a),
      cos(u) * sin(a) + sin(u) * cos(i) * cos(a),
      sin(u) * sin(i),
    ];
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const radius = (r, angle) => Math.acos((N.R / r) * cos(angle * rad)) - angle * rad;
  const blocked = (o, j, t) =>
    o.disabled.includes(j) || (o.outage === j && t >= o.start * 60 && t < (o.start + o.length) * 60);
  function run(flight, config = {}, record = true) {
    const p = flight.plan,
      begin = flight.summary.duration,
      sites = N.sites(p),
      o = validate(config, sites.length);
    const craft = formation(p, o),
      r = craft[0].path.r,
      cosLimit = cos(radius(r, o.angle)),
      night = -Math.sqrt(1 - (N.R / r) ** 2);
    const initial = N.analyze(flight).summary.queue,
      size = (p.payload * step) / 8;
    const stations = sites.map((s) => ({ ...s, seconds: 0, received: 0, relayed: 0, conflicts: 0 }));
    const jobs = o.targets.map((t, i) => ({
      ...t,
      id: i,
      vec: N.unit(t.lat, t.lon),
      captured: null,
      delivered: null,
      owner: -1,
      opportunities: 0,
      best: -90,
      litSlots: 0,
      sent: 0,
    }));
    const nodes = craft.map(({ id }) => {
      const charge = id === 0 ? Math.min(...flight.summary.craft.map((v) => v.charge)) : p.charge;
      return {
        charge,
        min: charge,
        queue: id === 0 ? initial : 0,
        files: id === 0 && initial > 0 ? [{ job: null, left: initial }] : [],
        safe: false,
        mode: "",
        light: null,
        sent: 0,
        pictures: 0,
        safeSeconds: 0,
      };
    });
    const frames = [],
      events = [];
    let delivered = 0,
      relayed = 0,
      generated = 0,
      completed = 0,
      score = 0;
    const event = (time, id, type, text) => {
      if (record) events.push({ time_s: time, vehicle: id < 0 ? "Network" : craft[id].name, type, text });
    };
    function send(v, amount, end, id) {
      let left = Math.min(amount, v.queue);
      while (left > 1e-10 && v.files.length) {
        const f = v.files[0],
          part = Math.min(f.left, left);
        left -= part;
        f.left -= part;
        v.queue -= part;
        v.sent += part;
        delivered += part;
        if (f.job) f.job.sent += part;
        if (f.left < 1e-9) {
          v.files.shift();
          if (f.job) {
            f.job.delivered = end;
            completed++;
            score += f.job.priority;
            event(end, id, "Delivered", f.job.name + " · " + f.job.priority + " pts");
          }
        }
      }
      if (!v.files.length) v.queue = 0;
    }
    const duration = o.hours * 3600;
    for (let t = 0; t <= duration; t += step) {
      const end = t + step,
        mid = begin + t + step / 2,
        solar = sun(p, mid);
      const pos = craft.map((k) => k.path.sample(mid));
      const lights = pos.map((q) => dot(q.vec, solar) >= night);
      const state = nodes.map((v, i) => ({
        charge: v.charge,
        queue: v.queue,
        light: lights[i],
        mode: "Idle",
        peer: -1,
        station: -1,
        target: -1,
        mb: 0,
      }));
      if (record) frames.push({ t, state, completed, score, delivered, relayed, generated });
      if (t === duration) {
        state.forEach((s) => (s.mode = "End"));
        break;
      }
      if (o.outage >= 0 && !o.disabled.includes(o.outage)) {
        if (t === o.start * 60) event(t, -1, "Outage", sites[o.outage].name + " offline");
        if (t === (o.start + o.length) * 60) event(t, -1, "Restored", sites[o.outage].name + " online");
      }
      const free = new Set(),
        stationUsed = new Set();
      nodes.forEach((v, i) => {
        if (v.light !== null && v.light !== lights[i]) event(t, i, "Sun", lights[i] ? "Sunrise" : "Eclipse");
        v.light = lights[i];
        if (v.charge <= p.reserve) v.safe = true;
        if (v.charge >= p.reserve + 5) v.safe = false;
        if (v.safe) {
          state[i].mode = "Reserve";
          v.safeSeconds += step;
        } else free.add(i);
      });
      const candidates = [];
      for (const j of jobs) {
        if (j.captured !== null) continue;
        const lit = dot(j.vec, solar) > 0;
        let visible = false;
        for (let i = 0; i < pos.length; i++) {
          const c = dot(pos[i].vec, j.vec);
          if (c < cosLimit - 1e-12) continue;
          visible = true;
          const el = N.access(pos[i], j, r).elevation;
          j.best = Math.max(j.best, el);
          if (size > 0 && (!o.dayOnly || lit) && nodes[i].queue + size <= p.storage + 1e-9)
            candidates.push({ i, j, el });
        }
        if (visible) {
          j.opportunities++;
          if (lit) j.litSlots++;
        }
      }
      function image() {
        candidates.sort(
          (a, b) =>
            (o.policy === "nearest" ? 0 : b.j.priority - a.j.priority) ||
            b.el - a.el ||
            a.i - b.i ||
            a.j.id - b.j.id,
        );
        for (const { i, j } of candidates) {
          if (!free.has(i) || j.captured !== null) continue;
          free.delete(i);
          state[i].mode = "Image";
          state[i].target = j.id;
          state[i].mb = size;
          j.owner = i;
          j.captured = end;
          nodes[i].queue += size;
          nodes[i].pictures++;
          generated += size;
          nodes[i].files.push({ job: j, left: size });
          event(end, i, "Image", j.name + " · " + size.toFixed(1) + " MB");
        }
      }
      if (o.policy !== "delivery") image();
      const offers = [];
      for (let s = 0; s < sites.length; s++) {
        if (blocked(o, s, t) || p.radio === 0) continue;
        const bidders = new Set();
        for (const via of free) {
          const el = N.access(pos[via], sites[s], r).elevation;
          if (el < p.mask) continue;
          const rate = N.downlink(el, p);
          for (const i of free) {
            if (nodes[i].queue <= 1e-10) continue;
            const relay = i !== via;
            // Equal orbital radii. The chord midpoint must clear Earth's surface by 10 km.
            if (relay && (!o.relay || dot(pos[i].vec, pos[via].vec) < 2 * ((N.R + 10) / r) ** 2 - 1))
              continue;
            const mb = Math.min(nodes[i].queue, (step / 8) * (relay ? Math.min(8, rate) : rate));
            offers.push({ i, via, s, mb, relay, el });
            bidders.add(i);
          }
        }
        if (bidders.size > 1) stations[s].conflicts++;
      }
      offers.sort(
        (a, b) => b.mb - a.mb || Number(a.relay) - Number(b.relay) || b.el - a.el || a.i - b.i || a.s - b.s,
      );
      for (const { i, via, s, mb, relay } of offers) {
        if (!free.has(i) || !free.has(via) || stationUsed.has(s)) continue;
        stationUsed.add(s);
        free.delete(i);
        free.delete(via);
        const station = stations[s];
        station.received += mb;
        station.seconds += step;
        if (relay) {
          station.relayed += mb;
          relayed += mb;
          Object.assign(state[via], { mode: "Relay", peer: i, station: s, mb });
        }
        Object.assign(state[i], {
          mode: relay ? "Forward" : "Downlink",
          peer: relay ? via : -1,
          station: s,
          mb,
        });
        send(nodes[i], mb, end, i);
      }
      if (o.policy === "delivery") image();
      nodes.forEach((v, i) => {
        const f = state[i],
          tag = [f.mode, f.station, f.peer].join("/");
        if (
          v.mode !== tag &&
          f.mode !== "Image" &&
          (f.mode !== "Idle" || (v.safeSeconds && v.mode.startsWith("Reserve")))
        ) {
          const target = f.station >= 0 ? stations[f.station].name : "";
          event(
            t,
            i,
            f.mode,
            f.peer >= 0
              ? craft[f.peer].name + " · " + target
              : target || (v.safe ? "Charging only" : "Back online"),
          );
        }
        v.mode = tag;
        const watts = { Idle: 2.6, Reserve: 0.8, Image: 6.2, Downlink: 5.4, Forward: 4.2, Relay: 6.5 }[
          f.mode
        ];
        v.charge = D.clamp(
          v.charge + (((lights[i] ? p.solar : 0) - watts) * step) / (36 * p.capacity),
          0,
          100,
        );
        v.min = Math.min(v.min, v.charge);
      });
    }
    const waiting = nodes.reduce((s, v) => s + v.queue, 0);
    const summary = {
      duration,
      begin,
      satellites: craft.length,
      initial,
      generated,
      delivered,
      waiting,
      relayed,
      completed,
      lastReceipt: Math.max(0, ...jobs.map((j) => j.delivered || 0)) || null,
      captured: jobs.filter((j) => j.captured !== null).length,
      requests: jobs.length,
      score,
      possible: jobs.reduce((s, j) => s + j.priority, 0),
      minCharge: Math.min(...nodes.map((v) => v.min)),
      conflicts: stations.reduce((s, j) => s + j.conflicts, 0),
    };
    return {
      plan: p,
      o,
      craft,
      stations,
      jobs,
      frames,
      events: events.sort((a, b) => a.time_s - b.time_s),
      summary,
      resources: nodes.map(({ charge, min, queue, sent, pictures, safeSeconds }) => ({
        charge,
        min,
        queue,
        sent,
        pictures,
        safeSeconds,
      })),
    };
  }
  function rows(result) {
    return result.jobs.map((j) => ({
      target: j.name,
      latitude: j.lat,
      longitude: j.lon,
      priority: j.priority,
      craft: result.craft[j.owner]?.name || "",
      visible_s: j.opportunities * step,
      sunlit_s: j.litSlots * step,
      captured_s: j.captured ?? "",
      delivered_s: j.delivered ?? "",
      sent_MB: j.sent,
    }));
  }
  function encode(result) {
    return JSON.stringify({ type: "Tandem fleet", plan: result.plan, config: result.o }, null, 2) + "\n";
  }
  function decode(text) {
    if (typeof text !== "string" || text.length > 65536) throw Error("Choose a fleet file up to 64 KB.");
    const data = JSON.parse(text);
    if (data?.type !== "Tandem fleet" || !data.config || !Array.isArray(data.config.targets))
      throw Error("Choose a Tandem fleet file.");
    const plan = T.validate(data.plan);
    return { plan, config: validate(data.config, N.sites(plan).length) };
  }
  return {
    step,
    themes,
    points,
    defaults,
    validate,
    formation,
    sun,
    dot,
    radius,
    blocked,
    run,
    rows,
    encode,
    decode,
  };
})();
if (typeof module === "object") module.exports = Fleet;
