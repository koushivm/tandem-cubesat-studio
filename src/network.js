"use strict";
const Network = (() => {
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const rad = Math.PI / 180,
    R = 6371,
    spin = (2 * Math.PI) / 86164.1;
  const presets = [
    ["Chennai", 13.08, 80.27],
    ["Svalbard", 78.2, 15.6],
    ["Canberra", -35.3, 149.1],
    ["Quito", -0.18, -78.47],
    ["Cape Town", -33.93, 18.42],
    ["Hilo", 19.72, -155.08],
    ["Reykjavík", 64.15, -21.94],
    ["Tokyo", 35.68, 139.69],
  ];
  const unit = (lat, lon) => [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
  ];
  function sites(p) {
    const named = presets.find(([n, a, b]) => a === p.latitude && b === p.longitude);
    return [
      named || ["Custom", p.latitude, p.longitude],
      ...(p.network ? presets.filter((s) => s !== named) : []),
    ].map(([name, lat, lon]) => ({ name, lat, lon, vec: unit(lat, lon) }));
  }
  function orbit(p) {
    const r = R + p.altitude,
      { n, period } = D.orbit(p.altitude),
      i = p.inclination * rad;
    function sample(t) {
      const u = p.anomaly * rad + n * t,
        node = p.node * rad - spin * t;
      const x = Math.cos(u),
        y = Math.sin(u) * Math.cos(i),
        z = Math.sin(u) * Math.sin(i);
      const vec = [x * Math.cos(node) - y * Math.sin(node), x * Math.sin(node) + y * Math.cos(node), z];
      return { t, vec, lat: Math.asin(z) / rad, lon: Math.atan2(vec[1], vec[0]) / rad };
    }
    return { r, n, period, sample };
  }
  function access(position, site, r) {
    const c = position.vec.reduce((sum, v, j) => sum + v * site.vec[j], 0);
    const range = Math.sqrt(Math.max(0, r * r + R * R - 2 * r * R * c));
    const elevation = Math.asin(D.clamp((r * c - R) / range, -1, 1)) / rad;
    return { site: site.name, range, elevation };
  }
  function downlink(elevation, p) {
    // Illustrative adaptive coding curve, independent of the onboard control link.
    return elevation >= p.mask ? p.radio * (0.18 + 0.82 * Math.sin(elevation * rad)) : 0;
  }
  function analyze(result) {
    const p = result.plan,
      path = orbit(p),
      stations = sites(p);
    let queue = 0,
      generated = 0,
      delivered = 0,
      dropped = 0,
      connected = 0,
      firstLoss = null;
    const totals = stations.map((site) => ({ site: site.name, seconds: 0, MB: 0 }));
    const frames = result.history.map((f, t) => {
      const pos = path.sample(t),
        links = stations.map((s) => access(pos, s, path.r));
      let best = 0;
      for (let j = 1; j < links.length; j++) if (links[j].elevation > links[best].elevation) best = j;
      const ref = links[best],
        contact = ref.elevation >= p.mask,
        rate = downlink(ref.elevation, p);
      const frame = {
        ...pos,
        links,
        station: contact ? ref.site : null,
        elevation: ref.elevation,
        range: ref.range,
        rate,
        queue,
        delivered,
        generated,
        dropped,
      };
      if (t < result.history.length - 1) {
        const produced = f.collecting ? p.payload / 8 : 0;
        const sent = Math.min(rate / 8, queue + produced);
        generated += produced;
        delivered += sent;
        queue += produced - sent;
        if (contact) {
          connected++;
          totals[best].seconds++;
          totals[best].MB += sent;
        }
        if (queue > p.storage) {
          firstLoss ??= t + 1;
          dropped += queue - p.storage;
          queue = p.storage;
        }
      }
      return frame;
    });
    return {
      mask: p.mask,
      frames,
      totals,
      summary: { generated, delivered, dropped, queue, connected, firstLoss },
      stations,
      path,
    };
  }
  function forecast(p, hours = 6) {
    if (!Number.isInteger(hours) || hours < 1 || hours > 24) throw RangeError("Forecast 1 to 24 hours.");
    const path = orbit(p),
      stations = sites(p),
      until = hours * 3600;
    const rows = [],
      active = stations.map(() => null);
    // Integrate visible one-second intervals. end_s is exclusive.
    for (let t = 0; t <= until; t++) {
      const point = path.sample(t);
      for (let j = 0; j < stations.length; j++) {
        const link = access(point, stations[j], path.r);
        if (link.elevation >= p.mask && t < until) {
          const a = (active[j] ??= {
            station: link.site,
            start_s: t,
            end_s: t,
            duration_s: 0,
            peak_deg: -90,
            closest_km: Infinity,
            capacity_MB: 0,
            peak_s: t,
          });
          a.end_s = t + 1;
          a.duration_s++;
          a.capacity_MB += downlink(link.elevation, p) / 8;
          if (link.elevation > a.peak_deg) {
            a.peak_deg = link.elevation;
            a.peak_s = t;
            a.closest_km = link.range;
          }
        } else if (active[j]) {
          rows.push(active[j]);
          active[j] = null;
        }
      }
    }
    return rows.sort((a, b) => a.start_s - b.start_s);
  }
  function recorder(net) {
    return net.frames.map((f) => ({
      time_s: f.t,
      latitude_deg: f.lat,
      longitude_deg: f.lon,
      site: f.station || "Offline",
      highest_elevation_deg: f.elevation,
      range_km: f.range,
      rate_Mbps: f.rate,
      stored_MB: f.queue,
      delivered_MB: f.delivered,
      lost_MB: f.dropped,
      generated_MB: f.generated,
    }));
  }
  return { R, rad, spin, presets, unit, sites, orbit, access, downlink, analyze, forecast, recorder };
})();
if (typeof module === "object") module.exports = Network;
