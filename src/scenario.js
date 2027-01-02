"use strict";
// All public distances in km, angles in degrees, elapsed times in SI seconds.
const Scenario = (() => {
  const { sin, cos, atan2, asin, acos, sqrt, PI, hypot } = Math;
  const rad = PI / 180,
    R = 6378.137,
    mu = 398600.4418,
    J2 = 0.00108262668,
    spin = (360.98564736629 * rad) / 86400,
    c = 299792.458;
  const clamp = (x) => Math.max(-1, Math.min(1, x));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const wrap = (x) => ((x % 360) + 360) % 360;
  const days = (epoch) => (Date.parse(epoch) - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const sidereal = (epoch) => wrap(280.46061837 + 360.98564736629 * days(epoch));
  const utc = (s, t) => new Date(Date.parse(s.epoch) + Math.round(t * 1000)).toISOString();
  const satellite = (
    name = "Kestrel",
    perigee_km = 510,
    apogee_km = 530,
    inclination_deg = 51.6,
    raan_deg = 0,
    mean_deg = 0,
  ) => ({
    name,
    perigee_km,
    apogee_km,
    inclination_deg,
    raan_deg,
    argument_deg: 0,
    mean_deg,
    sensor_deg: 52,
    model: "J2",
  });
  const site = (name = "Chennai", lat_deg = 13.08, lon_deg = 80.27, kind = "Facility") => ({
    name,
    lat_deg,
    lon_deg,
    kind,
    mask_deg: 10,
  });
  function demo() {
    const epoch = "2027-01-02T04:30:00Z",
      node = wrap(sidereal(epoch) + 69);
    return {
      name: "Indian Ocean survey",
      epoch,
      minutes: 360,
      step_s: 30,
      frequency_mhz: 2200,
      eirp_dbw: 12,
      gain_dbi: 24,
      loss_db: 3,
      threshold_dbm: -105,
      satellites: [
        satellite("Kestrel", 510, 530, 51.6, node, 4),
        satellite("Meridian", 640, 780, 97.6, wrap(node + 60), 49),
        satellite("Lyra", 430, 1380, 32, wrap(node - 42), 15),
      ],
      sites: [
        site(),
        site("Canberra", -35.3, 149.1),
        site("Cape Town", -33.93, 18.42),
        site("Cauvery delta", 10.83, 79.81, "Target"),
      ],
    };
  }
  function fromPlan(p) {
    const s = demo();
    s.name = "Flight deck orbit";
    const k = satellite(
      "Kestrel",
      p.altitude,
      p.altitude,
      p.inclination,
      wrap(p.node + sidereal(s.epoch)),
      p.anomaly,
    );
    k.model = "Kepler";
    s.satellites = [k];
    s.sites = [{ ...site("Home", p.latitude, p.longitude), mask_deg: p.mask }];
    return s;
  }
  const fields = {
    scenario: [
      ["minutes", "Duration", "min", 10, 1440],
      ["step_s", "Sample interval", "s", 5, 120],
      ["frequency_mhz", "Carrier", "MHz", 1, 100000],
      ["eirp_dbw", "Transmit EIRP", "dBW", -60, 100],
      ["gain_dbi", "Receive gain", "dBi", -30, 100],
      ["loss_db", "Other losses", "dB", 0, 100],
      ["threshold_dbm", "Sensitivity", "dBm", -200, 10],
    ],
    satellites: [
      ["perigee_km", "Perigee height", "km", 160, 40000],
      ["apogee_km", "Apogee height", "km", 160, 40000],
      ["inclination_deg", "Inclination", "°", 0, 180],
      ["raan_deg", "RAAN", "°", 0, 360],
      ["argument_deg", "Arg. of perigee", "°", 0, 360],
      ["mean_deg", "Mean anomaly", "°", 0, 360],
      ["sensor_deg", "Sensor half-angle", "°", 1, 90],
    ],
    sites: [
      ["lat_deg", "Latitude", "°", -90, 90],
      ["lon_deg", "Longitude", "°", -180, 180],
      ["mask_deg", "Min. elevation", "°", 0, 89],
    ],
  };
  const check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const object = (v) => v && typeof v === "object" && !Array.isArray(v);
  const label = (v) => typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,39}$/u.test(v);
  function validate(input) {
    const names = new Set();
    function row(item, group) {
      check(
        object(item) && label(item.name),
        "Use a name of 1–40 characters beginning with a letter or number.",
      );
      const r = { name: item.name.trim() };
      if (group !== "scenario") {
        const id = r.name.toLowerCase();
        check(!names.has(id), "Object names must be unique.");
        names.add(id);
      }
      for (const [key, title, unit, lo, hi] of fields[group]) {
        const n = item[key];
        check(
          Number.isFinite(n) &&
            n >= lo &&
            n <= hi &&
            (!["minutes", "step_s"].includes(key) || Number.isInteger(n)),
          title + " must be " + lo + " to " + hi + " " + unit + ".",
        );
        r[key] = n;
      }
      if (group === "satellites") {
        check(["J2", "Kepler"].includes(item.model), "Choose Kepler or J2.");
        r.model = item.model;
        check(r.apogee_km >= r.perigee_km, "Apogee must be at least the perigee height.");
      } else if (group === "sites") {
        check(["Facility", "Target"].includes(item.kind), "Choose Facility or Target.");
        r.kind = item.kind;
      }
      const keys =
        group === "scenario" ? [...Object.keys(r), "epoch", "satellites", "sites"] : Object.keys(r);
      check(
        Object.keys(item).every((k) => keys.includes(k)),
        "Unrecognized " + group + " property.",
      );
      return r;
    }
    const s = row(input, "scenario");
    check(
      typeof input.epoch === "string" &&
        /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(input.epoch) &&
        Number.isFinite(Date.parse(input.epoch)) &&
        new Date(input.epoch).toISOString().replace(".000Z", "Z") === input.epoch,
      "Choose a valid UTC date in 2000–2099 with whole seconds.",
    );
    s.epoch = input.epoch;
    for (const [group, limit] of [
      ["satellites", 8],
      ["sites", 12],
    ]) {
      const items = input[group];
      check(
        Array.isArray(items) && items.length >= 1 && items.length <= limit,
        "Choose 1–" + limit + " " + group + ".",
      );
      s[group] = items.map((x) => row(x, group));
    }
    return s;
  }
  function times(s) {
    const end = s.minutes * 60,
      a = [];
    for (let t = 0; t < end; t += s.step_s) a.push(t);
    a.push(end);
    return a;
  }
  function documentOf(raw) {
    check(object(raw) && raw.type === "Tandem scenario", "Select a Tandem scenario file.");
    const scenario = validate(raw.scenario);
    const satellite = raw.satellite,
      site = raw.site;
    check(
      Number.isInteger(satellite) &&
        scenario.satellites[satellite] &&
        Number.isInteger(site) &&
        scenario.sites[site],
      "Invalid satellite or site selection.",
    );
    let channel = null;
    if (raw.channel != null) {
      const q = raw.channel;
      check(
        label(q.name) && typeof q.unit === "string" && /^[\p{L}\p{N} %°/._^+-]{1,16}$/u.test(q.unit),
        "Check channel name and unit.",
      );
      check(
        Array.isArray(q.values) &&
          q.values.length === times(scenario).length &&
          q.values.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e15),
        "Provide one finite value (magnitude ≤ 1e15) per sample including the endpoint.",
      );
      channel = { name: q.name, unit: q.unit, values: q.values.slice() };
    }
    return { type: "Tandem scenario", scenario, satellite, site, channel };
  }
  const pack = (scenario = demo(), satellite = 0, site = 0, channel = null) =>
    documentOf({ type: "Tandem scenario", scenario, satellite, site, channel });
  function sun(s, t) {
    const d = days(s.epoch) + t / 86400,
      g = rad * wrap(357.529 + 0.98560028 * d),
      L = rad * wrap(280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g)),
      e = (23.439 - 0.00000036 * d) * rad,
      theta = sidereal(s.epoch) * rad + spin * t;
    return [
      cos(L) * cos(theta) + sin(L) * cos(e) * sin(theta),
      -cos(L) * sin(theta) + sin(L) * cos(e) * cos(theta),
      sin(L) * sin(e),
    ];
  }
  function orbit(s, k) {
    const a = R + (k.apogee_km + k.perigee_km) / 2,
      e = (k.apogee_km - k.perigee_km) / (2 * a),
      b = sqrt(1 - e * e),
      n = sqrt(mu / a ** 3);
    const inc = k.inclination_deg * rad,
      ci = cos(inc),
      si = sin(inc),
      scale = k.model === "J2" ? 1.5 * J2 * n * (R / (a * b * b)) ** 2 : 0;
    const nodeRate = -scale * ci,
      apsisRate = (scale * (5 * ci * ci - 1)) / 2,
      theta0 = sidereal(s.epoch) * rad,
      epochNode = k.raan_deg * rad - theta0;
    function sample(t, offset = 0) {
      // Offset sweeps the instantaneous ellipse for rendering, keeping its orientation fixed.
      const M = wrap(k.mean_deg + (n * t + offset) / rad) * rad;
      let E = e < 0.6 ? M : PI;
      for (let j = 0; j < 16; j++) {
        const dx = (E - e * sin(E) - M) / (1 - e * cos(E));
        E -= dx;
        if (Math.abs(dx) < 1e-13) break;
      }
      const u = k.argument_deg * rad + apsisRate * t,
        h = epochNode + (nodeRate - spin) * t,
        cu = cos(u),
        su = sin(u),
        ch = cos(h),
        sh = sin(h);
      const x = a * (cos(E) - e),
        y = a * b * sin(E),
        v = n / (1 - e * cos(E));
      const X = cu * x - su * y,
        Y = su * x + cu * y;
      const dX = -a * v * (cu * sin(E) + su * b * cos(E)) - apsisRate * Y,
        dY = a * v * (-su * sin(E) + cu * b * cos(E)) + apsisRate * X;
      const pos = [ch * X - sh * ci * Y, sh * X + ch * ci * Y, si * Y],
        r = a * (1 - e * cos(E)),
        vec = pos.map((q) => q / r);
      const vel = [
        ch * dX - sh * ci * dY - (nodeRate - spin) * pos[1],
        sh * dX + ch * ci * dY + (nodeRate - spin) * pos[0],
        si * dY,
      ];
      return { r, pos, vel, vec, lat: asin(clamp(vec[2])) / rad, lon: atan2(vec[1], vec[0]) / rad };
    }
    return { a, e, n, period: (2 * PI) / n, nodeRate, apsisRate, sample };
  }
  function ground(k) {
    const a = k.lat_deg * rad,
      b = k.lon_deg * rad;
    return {
      ...k,
      vec: [cos(a) * cos(b), cos(a) * sin(b), sin(a)],
      east: [-sin(b), cos(b), 0],
      north: [-sin(a) * cos(b), -sin(a) * sin(b), cos(a)],
    };
  }
  function geometry(p, j, k) {
    const d = p.pos.map((x, i) => x - R * j.vec[i]),
      range = hypot(...d),
      up = dot(d, j.vec),
      elevation = asin(clamp(up / range)) / rad;
    const off = acos(clamp(dot(d, p.vec) / range)) / rad;
    const margin =
      j.kind === "Target" ? Math.min(elevation - j.mask_deg, k.sensor_deg - off) : elevation - j.mask_deg;
    return { d, range, elevation, off, margin };
  }
  function footprint(p, j, k) {
    const elevation = j.mask_deg * rad,
      edge = acos((R * cos(elevation)) / p.r) - elevation;
    const half = k.sensor_deg * rad;
    return j.kind === "Target" && sin(half) < R / p.r
      ? Math.min(edge, asin((p.r * sin(half)) / R) - half)
      : edge;
  }
  function lit(p, solar) {
    return dot(p.vec, solar) >= -sqrt(1 - (R / p.r) ** 2);
  }
  function observe(s, k, path, j, t) {
    const p = path.sample(t),
      q = geometry(p, j, k),
      speed = dot(q.d, p.vel) / q.range;
    const free = 20 * Math.log10((4 * PI * q.range * s.frequency_mhz * 1e6) / c);
    const received = s.eirp_dbw + 30 + s.gain_dbi - s.loss_db - free;
    const [x, y, z] = p.pos,
      [vx, vy, vz] = p.vel;
    return {
      time_s: t,
      utc: utc(s, t),
      x_km: x,
      y_km: y,
      z_km: z,
      vx_km_s: vx,
      vy_km_s: vy,
      vz_km_s: vz,
      lat_deg: p.lat,
      lon_deg: p.lon,
      altitude_km: p.r - R,
      range_km: q.range,
      range_rate_km_s: speed,
      azimuth_deg: wrap(atan2(dot(q.d, j.east), dot(q.d, j.north)) / rad),
      elevation_deg: q.elevation,
      off_nadir_deg: q.off,
      access: q.margin >= 0,
      sunlit: lit(p, sun(s, t)),
      doppler_hz: (-speed * s.frequency_mhz * 1e6) / c,
      fspl_db: free,
      received_dbm: received,
      margin_db: received - s.threshold_dbm,
    };
  }
  // A complete pass (or a short gap) can fit between two samples.
  // Refine local extrema of signed footprint clearance as additional brackets.
  function intervals(duration, scan, fn) {
    check(
      Number.isFinite(duration) && duration > 0 && Number.isFinite(scan) && scan > 0,
      "Invalid scan interval.",
    );
    const nodes = [],
      extra = [],
      rows = [];
    for (let i = 0; i < duration; i += scan) nodes.push({ t: i, v: fn(i) });
    nodes.push({ t: duration, v: fn(duration) });
    for (let i = 0; i < nodes.length; i++) {
      const q = nodes[i],
        left = nodes[i - 1] ?? q,
        right = nodes[i + 1] ?? q;
      const sign = q.v < 0 ? 1 : -1;
      if (sign * (q.v - left.v) < 0 || sign * (q.v - right.v) < 0) continue;
      if (q.v === left.v && q.v === right.v) continue;
      const t = peak(left.t, right.t, (u) => sign * fn(u)),
        v = fn(t);
      if (v >= 0 !== q.v >= 0) extra.push({ t, v });
    }
    const samples = extra.length ? nodes.concat(extra).sort((a, b) => a.t - b.t) : nodes;
    let start = 0;
    for (let i = 1; i < samples.length; i++) {
      const on = samples[i - 1].v >= 0;
      if (samples[i].v >= 0 === on) continue;
      let a = samples[i - 1].t,
        b = samples[i].t;
      while (b - a > 0.001) {
        const m = (a + b) / 2;
        if (fn(m) >= 0 === on) a = m;
        else b = m;
      }
      const boundary = (a + b) / 2;
      if (on) rows.push([start, boundary]);
      else start = boundary;
    }
    if (samples.at(-1).v >= 0) rows.push([start, duration]);
    return rows;
  }
  function peak(a, b, fn) {
    let best = a,
      score = fn(a);
    for (let t = a + 20; t < b; t += 20) {
      const v = fn(t);
      if (v > score) {
        score = v;
        best = t;
      }
    }
    if (fn(b) > score) best = b;
    let l = Math.max(a, best - 20),
      r = Math.min(b, best + 20);
    for (let i = 0; i < 26; i++) {
      const d = (r - l) / 3;
      if (fn(l + d) > fn(r - d)) r -= d;
      else l += d;
    }
    return [a, b, (l + r) / 2, best].reduce((p, t) => (fn(t) > fn(p) ? t : p));
  }
  function coverage(windows, duration) {
    let end = 0,
      total = 0,
      gap = 0;
    const union = [];
    for (const { start_s: a, stop_s: b } of [...windows].sort((x, y) => x.start_s - y.start_s)) {
      gap = Math.max(gap, a - end);
      if (!union.length || a > end) union.push([a, b]);
      else union.at(-1)[1] = Math.max(end, b);
      total += Math.max(0, b - Math.max(a, end));
      end = Math.max(end, b);
    }
    return {
      covered_s: total,
      percent: (100 * total) / duration,
      longest_gap_s: Math.max(gap, duration - end),
      union,
    };
  }
  function compute(input) {
    const s = validate(input),
      paths = s.satellites.map((k) => orbit(s, k)),
      sites = s.sites.map(ground),
      duration = s.minutes * 60;
    const pairs = [],
      windows = [];
    for (const [i, k] of s.satellites.entries()) {
      const path = paths[i];
      // Cache the common ten-second scan across sites.
      const cache = new Map();
      function point(t) {
        if (t % 10) return path.sample(t);
        if (!cache.has(t)) cache.set(t, path.sample(t));
        return cache.get(t);
      }
      for (const [j, g] of sites.entries()) {
        const check = (t) => geometry(point(t), g, k);
        // Dot clearance is smooth even when the ground track goes straight overhead.
        const clearance = (t) => {
          const p = point(t);
          return dot(p.vec, g.vec) - cos(footprint(p, g, k));
        };
        const rows = intervals(duration, 10, clearance).map(([start_s, stop_s]) => {
          const peak_s = peak(start_s, stop_s, (t) => check(t).elevation),
            p = observe(s, k, path, g, peak_s);
          return {
            satellite: k.name,
            site: g.name,
            start_s,
            stop_s,
            start_utc: utc(s, start_s),
            stop_utc: utc(s, stop_s),
            duration_s: stop_s - start_s,
            peak_s,
            peak_deg: p.elevation_deg,
            range_at_peak_km: p.range_km,
            margin_at_peak_db: p.margin_db,
          };
        });
        windows.push(...rows);
        pairs.push({ satellite: i, site: j, windows: rows, ...coverage(rows, duration) });
      }
    }
    windows.sort((a, b) => a.start_s - b.start_s);
    const network = sites.map((g) => ({
      site: g.name,
      ...coverage(
        windows.filter((w) => w.site === g.name),
        duration,
      ),
    }));
    return { scenario: s, paths, sites, pairs, windows, network, duration };
  }
  function report(data, i, j) {
    const { scenario: s, paths, sites, pairs } = data;
    const path = paths[i],
      g = sites[j],
      k = s.satellites[i];
    check(path && g, "Invalid selection.");
    const sample = (t) => observe(s, k, path, g, t);
    return {
      pair: pairs[i * sites.length + j],
      samples: times(s).map(sample),
      orbit: {
        axis_km: path.a,
        eccentricity: path.e,
        period_s: path.period,
        node_deg_day: (path.nodeRate * 86400) / rad,
        apsis_deg_day: (path.apsisRate * 86400) / rad,
      },
    };
  }
  function analyze(raw) {
    const doc = documentOf(raw),
      d = compute(doc.scenario),
      out = report(d, doc.satellite, doc.site);
    return { ...out, network: d.network, windows: d.windows, channel: doc.channel };
  }
  return {
    R,
    mu,
    rad,
    spin,
    c,
    fields,
    wrap,
    sidereal,
    utc,
    validate,
    documentOf,
    pack,
    demo,
    site,
    satellite,
    fromPlan,
    orbit,
    ground,
    sun,
    lit,
    geometry,
    footprint,
    observe,
    intervals,
    coverage,
    compute,
    report,
    analyze,
    times,
  };
})();
if (typeof module === "object") module.exports = Scenario;
