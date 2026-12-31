"use strict";
const Instruments = (() => {
  const rad = Math.PI / 180,
    pi = Math.PI,
    TAU = 2 * pi;
  const mint = "#74e5bd",
    ice = "#7de2ff",
    amber = "#ffb070",
    white = "#dae6ef";
  function context(canvas) {
    const { width: w, height: h } = canvas.getBoundingClientRect();
    if (!w || !h) return null;
    const d = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const c = canvas.getContext("2d");
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, w, h);
    c.font = "11px monospace";
    c.lineWidth = 1;
    c.textAlign = "center";
    c.textBaseline = "middle";
    return { c, w, h };
  }
  function line(c, points, color, width = 1, dash = []) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function circle(c, x, y, r, fill, edge, width = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function label(c, s, x, y, color = white, size = 11, align = "center") {
    c.font = "bold " + size + "px monospace";
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(s, x, y);
  }
  function cross(c, x, y, r, color, width = 1) {
    line(
      c,
      [
        [x - r, y],
        [x + r, y],
      ],
      color,
      width,
    );
    line(
      c,
      [
        [x, y - r],
        [x, y + r],
      ],
      color,
      width,
    );
  }
  function space(c, w, h) {
    c.fillStyle = "#050e1c";
    c.fillRect(0, 0, w, h);
    for (let i = 1; i < 390; i++)
      circle(
        c,
        (((i * 21391) % 1877) / 1877) * w,
        (((i * 79) % 1543) / 1543) * h,
        i % 11 ? 0.5 : 1,
        i % 5 ? "#93a9c537" : "#cbe6fa90",
      );
  }
  function scope(canvas, info) {
    const ctx = context(canvas);
    if (!ctx) return;
    const { c, w, h } = ctx,
      small = w < 560,
      r = Math.min(w * 0.335, h * 0.35);
    space(c, w, h);
    const { x, z, gap, speed, range, status, vehicle, limit = 0.05, roll = 0, pass = false } = info;
    const color = status === "Docked" ? mint : pass ? ice : amber;
    const cx = w / 2,
      cy = h * 0.485;
    const field = Math.max(
      0.15,
      Math.abs(x) * 1.25,
      Math.abs(z) * 1.25,
      Math.min(10, Math.max(0, gap) * 0.17),
    );
    const u = r / field,
      tx = cx + x * u,
      ty = cy - z * u;
    const bg = c.createRadialGradient(cx, cy, 0, cx, cy, r * 1.6);
    bg.addColorStop(0, "#1d4767");
    bg.addColorStop(0.58, "#0e263c");
    bg.addColorStop(1, "#07112600");
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    for (let k = -7; k <= 7; k++) {
      line(
        c,
        [
          [cx - r * 1.25, cy + k * r * 0.16],
          [cx + r * 1.25, cy + k * r * 0.16],
        ],
        "#89d4fe11",
      );
      line(
        c,
        [
          [cx + k * r * 0.16, cy - r * 1.25],
          [cx + k * r * 0.16, cy + r * 1.25],
        ],
        "#89d4fe11",
      );
    }
    for (let i = 0; i < 72; i++) {
      const a = (i * TAU) / 72,
        at = (r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      line(
        c,
        [at((i % 6 ? 0.98 : 0.92) * r), at(r * 1.05)],
        i % 6 ? "#497290" : "#b2dcf1",
        i % 6 ? 1 : 2,
      );
    }
    for (const m of [0.5, 0.9, 1.1]) circle(c, cx, cy, m * r, null, "#91cfff36");
    cross(c, cx, cy, r * 1.15, "#82abc287");
    const tolerance = limit * u;
    circle(c, cx, cy, tolerance, "#75e2af15", mint, 1.6);
    cross(c, cx, cy, 7, mint, 2);
    const radius = r * (0.13 + 0.25 / (1 + Math.max(0, gap) * 3));
    c.save();
    c.translate(tx, ty);
    c.rotate(roll * rad);
    const alloy = c.createLinearGradient(-radius, -radius, radius, radius);
    ["#455e76", "#d2e9fa", "#334259", "#172537", "#9caec6"].forEach((col, i) =>
      alloy.addColorStop(i / 4, col),
    );
    circle(c, 0, 0, radius, null, "#040c11", radius * 0.3);
    circle(c, 0, 0, radius, null, alloy, radius * 0.21);
    circle(c, 0, 0, radius * 0.77, null, color, 1.5);
    for (let j = 0; j < 12; j++) {
      c.rotate(pi / 6);
      circle(c, radius, 0, radius * 0.043, "#111f30");
      if (j % 3 === 2) {
        c.fillStyle = color;
        c.fillRect(radius * 0.87, -radius * 0.085, radius * 0.4, radius * 0.17);
      }
    }
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, -radius * 0.5);
    c.lineTo(-radius * 0.12, -radius * 0.27);
    c.lineTo(radius * 0.12, -radius * 0.27);
    c.fill();
    c.restore();
    circle(c, tx, ty, 3.5, color, "#001124");
    line(
      c,
      [
        [cx, cy],
        [tx, ty],
      ],
      color,
      1.2,
      [3, 3],
    );
    const side = small ? 10 : 24;
    label(c, vehicle + " · " + status.toUpperCase(), side, 23, color, small ? 10 : 12, "left");
    label(
      c,
      range < 1 ? (range * 1000).toFixed(1) + " mm" : range.toFixed(2) + " m",
      w - side,
      23,
      white,
      12,
      "right",
    );
    label(c, "R  " + (1000 * x).toFixed(1) + " mm", side, h - 22, ice, 11, "left");
    label(c, "N  " + (1000 * z).toFixed(1) + " mm", w - side, h - 22, ice, 11, "right");
    label(c, "+N", cx, cy - r * 1.2, white);
    label(c, "+R", cx + r * 1.22, cy, white);
    if (!small) label(c, "SPEED  " + (speed * 1000).toFixed(1) + " mm/s", cx, h - 22, color);
  }
  let cartography;
  function texture() {
    if (cartography) return cartography;
    const map = document.createElement("canvas");
    map.width = 1440;
    map.height = 720;
    const c = map.getContext("2d");
    c.fillStyle = "#0b2540";
    c.fillRect(0, 0, 1440, 720);
    c.beginPath();
    for (const ring of Coast) {
      for (const [i, [lon, lat]] of ring.entries())
        c[i ? "lineTo" : "moveTo"]((lon + 180) * 4, (90 - lat) * 4);
      c.closePath();
    }
    c.fillStyle = "#276074";
    c.fill("evenodd");
    c.strokeStyle = "#6095a2";
    c.lineWidth = 1.1;
    c.stroke();
    for (let i = 0; i < 1440; i += 60)
      line(
        c,
        [
          [i, 0],
          [i, 720],
        ],
        "#93cce02b",
        1.4,
      );
    for (let j = 0; j < 720; j += 60)
      line(
        c,
        [
          [0, j],
          [1440, j],
        ],
        "#93cce02b",
        1.4,
      );
    cartography = { map, pixels: c.getImageData(0, 0, 1440, 720).data };
    return cartography;
  }
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
  function earth(canvas) {
    let globe = true,
      lock = true,
      lat = 20,
      lon = 70,
      drag = null,
      latest,
      cacheKey = "",
      cached;
    function paint(net = latest?.net, t = latest?.t) {
      if (!net) return;
      latest = { net, t };
      const ctx = context(canvas);
      if (!ctx) return;
      const { w, h, c } = ctx;
      const location = net.path.sample(t);
      if (lock) {
        lat = location.lat;
        lon = location.lon;
      }
      const center = Network.unit(lat, lon),
        east = Network.unit(0, lon + 90),
        north = Network.unit(lat + 90, lon);
      const radius = Math.min(h * 0.422, w * 0.425),
        cx = w / 2,
        cy = h * 0.505;
      const mapW = Math.min(w - 24, (h - 70) * 2),
        mapH = mapW / 2;
      function xy(pos) {
        const v = pos.vec;
        if (globe) return [cx + radius * dot(v, east), cy - radius * dot(v, north), dot(v, center) > 0];
        return [cx + (pos.lon / 360) * mapW, cy - (pos.lat / 180) * mapH, true];
      }
      space(c, w, h);
      if (globe) {
        const halo = c.createRadialGradient(cx, cy, radius * 0.82, cx, cy, radius * 1.3);
        halo.addColorStop(0, "#326e8740");
        halo.addColorStop(0.35, "#458ece60");
        halo.addColorStop(1, "#1968d000");
        c.fillStyle = halo;
        c.fillRect(0, 0, w, h);
        const key = [lat.toFixed(2), lon.toFixed(2), radius].join("-");
        if (key !== cacheKey) {
          cacheKey = key;
          const d = Math.round(Math.min(560, radius * 2.45));
          cached = document.createElement("canvas");
          cached.width = d;
          cached.height = d;
          const cc = cached.getContext("2d"),
            buf = cc.createImageData(d, d),
            src = texture().pixels;
          for (let y = 0; y < d; y++)
            for (let x = 0; x < d; x++) {
              const u = (2 * x + 1) / d - 1,
                v = 1 - (2 * y + 1) / d,
                f = 1 - u * u - v * v;
              if (f < 0) continue;
              const z = Math.sqrt(f);
              const vx = center[0] * z + east[0] * u + north[0] * v,
                vy = center[1] * z + east[1] * u + north[1] * v,
                vz = center[2] * z + north[2] * v;
              const i = Math.floor((Math.atan2(vy, vx) / rad + 180) * 4) % 1440,
                j = Math.min(719, Math.floor((90 - Math.asin(Dynamics.clamp(vz, -1, 1)) / rad) * 4));
              const shade = 0.37 + 0.85 * Math.max(0, z * 0.83 + v * 0.5 - u * 0.29);
              const rim = Math.pow(1 - z, 3);
              for (let k = 0; k < 3; k++)
                buf.data[4 * (y * d + x) + k] =
                  src[4 * (1440 * j + i) + k] * shade + rim * [52, 168, 252][k];
              buf.data[4 * (y * d + x) + 3] = 255;
            }
          cc.putImageData(buf, 0, 0);
        }
        c.drawImage(cached, cx - radius, cy - radius, radius * 2, radius * 2);
        circle(c, cx, cy, radius, null, "#78d6ff92", 1.4);
      } else c.drawImage(texture().map, cx - mapW / 2, cy - mapH / 2, mapW, mapH);
      let prev = null;
      for (let j = -155; j <= 155; j++) {
        const point = xy(net.path.sample(t + (net.path.period * j) / 310));
        if (prev && point[2] && prev[2] && (globe || Math.abs(prev[0] - point[0]) < mapW * 0.5))
          line(c, [prev, point], j <= 0 ? ice : amber, 2, j > 0 ? [4, 3] : []);
        prev = point;
      }
      const sat = xy(location),
        occupied = [];
      const links = net.stations.map((site) => Network.access(location, site, net.path.r));
      const best = links.reduce((a, b) => (a.elevation >= b.elevation ? a : b));
      for (const [idx, site] of net.stations.entries()) {
        const [x, y, visible] = xy(site);
        if (!visible) continue;
        const linked = links[idx] === best && best.elevation >= net.mask;
        if (linked && sat[2] && (globe || Math.abs(x - sat[0]) < mapW * 0.5))
          line(c, [[x, y], sat], mint, 2, [3, 3]);
        circle(c, x, y, linked ? 6 : 4, linked ? mint : amber, "#03192a", 1.5);
        const align = x > w - 90 ? "right" : "left",
          dir = align === "left" ? 1 : -1;
        if (w > 520 || idx === 0 || linked) {
          let dy = y - 9;
          if (occupied.some((o) => Math.abs(o[0] - x) < 82 && Math.abs(o[1] - dy) < 15)) dy += 28;
          occupied.push([x, dy]);
          c.shadowBlur = 5;
          c.shadowColor = "#000";
          label(c, site.name, x + dir * 8, dy, linked ? mint : white, 11, align);
          c.shadowBlur = 0;
        }
      }
      if (sat[2]) {
        circle(c, sat[0], sat[1], 13, "#8beafb25", ice);
        circle(c, sat[0], sat[1], 5, white, "#07162b", 2);
      }
      label(
        c,
        globe ? (lock ? "TRACKING KESTREL" : "FREE ROTATION") : "GROUND TRACK",
        16,
        20,
        white,
        11,
        "left",
      );
      label(c, "T+" + duration(t), w - 16, 20, ice, 11, "right");
      label(c, "PAST ARC", 16, h - 17, ice, 10, "left");
      label(c, "PREDICTED ARC", w - 16, h - 17, amber, 10, "right");
    }
    function duration(t) {
      return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
        .map((x) => String(x).padStart(2, "0"))
        .join(":");
    }
    canvas.onpointerdown = (e) => {
      if (globe) {
        drag = [e.clientX, e.clientY, lat, lon];
        canvas.setPointerCapture(e.pointerId);
      }
    };
    canvas.onpointermove = (e) => {
      if (!drag) return;
      lock = false;
      lon = drag[3] - (e.clientX - drag[0]) * 0.32;
      lat = Dynamics.clamp(drag[2] + (e.clientY - drag[1]) * 0.32, -89, 89);
      paint();
    };
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => (drag = null);
    new ResizeObserver(() => paint()).observe(canvas);
    return {
      paint,
      set(mode) {
        globe = mode !== "map";
        lock = true;
        paint();
      },
    };
  }
  return { earth, scope };
})();
