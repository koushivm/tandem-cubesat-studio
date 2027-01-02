"use strict";
// Orthographic globe and equirectangular map use the same Earth-fixed vectors.
const Atlas = (() => {
  const N = Network,
    F = Fleet,
    rad = N.rad,
    { sin, cos, asin, atan2, PI, sqrt } = Math;
  const cyan = "#80edff",
    coral = "#ffac66",
    mint = "#70efbf",
    violet = "#b39aff",
    white = "#f0faff";
  const colors = [cyan, coral, violet, mint];
  const V = (lon, lat) => [cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)];
  const wrap = (x) => atan2(sin(x), cos(x));
  function create(canvas, select, place) {
    const ctx = canvas.getContext("2d"),
      tile = document.createElement("canvas"),
      tex = tile.getContext("2d");
    let longitude = 84 * rad,
      latitude = 18 * rad,
      flat = false,
      follow = false,
      zoom = 1,
      position,
      lastKey = "",
      last,
      drag,
      marks = [];
    function basis() {
      const front = V(longitude, latitude),
        right = V(longitude + PI / 2, 0),
        up = V(longitude, latitude + PI / 2);
      const { w, h } = position;
      const R = flat ? Math.min((w - 16) / 2, h - 18) : Math.min(w, h) * 0.345 * zoom;
      function project(v, s = 1) {
        if (flat)
          return [w / 2 + (atan2(v[1], v[0]) * R) / PI, h / 2 - (asin(Dynamics.clamp(v[2], -1, 1)) * R) / PI];
        const z = F.dot(v, front);
        if (z < 0 && s * s * (1 - z * z) < 0.9999999) return null;
        return [w / 2 + R * s * F.dot(v, right), h / 2 - R * s * F.dot(v, up)];
      }
      function inverse(x, y) {
        if (flat) return Math.abs(x) <= 1 && Math.abs(y) <= 0.5 ? V(PI * x, PI * y) : null;
        const q = 1 - x * x - y * y;
        if (q < 0) return null;
        const z = sqrt(q);
        return front.map((v, i) => z * v + x * right[i] + y * up[i]);
      }
      return { front, right, up, project, inverse, R };
    }
    // Cache a per-camera raster. Shadows change with the shared solar vector.
    function surface(b, sun, time) {
      const n = flat ? 960 : Math.min(660, Math.ceil(b.R * 2.3));
      const key = [flat, n, longitude, latitude, ...sun].join("/");
      if (key === lastKey) return;
      const height = flat ? n / 2 : n;
      tile.width = n;
      tile.height = height;
      const { mask, terrain, clouds, cities } = Horizon.textureAtlas(),
        frame = tex.createImageData(n, height),
        a = frame.data;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < n; x++) {
          const dx = ((x + 0.5) * 2) / n - 1,
            dy = (height - 1 - 2 * y) / n;
          let X,
            Y,
            Z,
            u,
            v,
            rim = 0;
          if (flat) {
            u = (x + 0.5) / n;
            v = (y + 0.5) / height;
            X = cos(PI * dy) * cos(PI * dx);
            Y = cos(PI * dy) * sin(PI * dx);
            Z = sin(PI * dy);
          } else {
            const q = 1 - dx * dx - dy * dy;
            if (q < 0) continue;
            const z = sqrt(q);
            rim = (1 - z) ** 3;
            X = z * b.front[0] + dx * b.right[0] + dy * b.up[0];
            Y = z * b.front[1] + dx * b.right[1] + dy * b.up[1];
            Z = z * b.front[2] + dy * b.up[2];
            u = 0.5 + atan2(Y, X) / (2 * PI);
            v = 0.5 - asin(Dynamics.clamp(Z, -1, 1)) / PI;
          }
          const m = Math.min(1535, (v * 1536) | 0) * 3072 + (((u * 3072) | 0) % 3072),
            j = Math.min(1023, (v * 1024) | 0) * 1024 + (((u * 1024) | 0) % 1024);
          const land = mask[m] / 255,
            h = terrain[j] / 255,
            cloud = clouds[j] / 255;
          const light = X * sun[0] + Y * sun[1] + Z * sun[2],
            d = Dynamics.clamp(0.39 + light * 1.45, 0, 1);
          const haze = cloud * (18 + 95 * d),
            city = (cities[j] / 255) * land * (1 - d);
          const glacier = Math.max(0, Math.abs(Z) - 0.94) * 12 * d;
          const k = (y * n + x) * 4;
          a[k] = 6 + land * (9 + d * (16 + 56 * h)) + haze + rim * 67 + city * 244 + glacier * 160;
          a[k + 1] =
            22 + d * 35 + land * (19 + d * (28 + 44 * h)) + haze + rim * 123 + city * 155 + glacier * 143;
          a[k + 2] =
            48 + d * 67 + land * (9 + d * (10 * h - 34)) + haze + rim * 156 + city * 46 + glacier * 118;
          a[k + 3] = 255;
        }
      tex.putImageData(frame, 0, 0);
      lastKey = key;
    }
    function draw(data, frame, elapsed, focus, adding, tracks) {
      last = [data, frame, elapsed, focus, adding, tracks];
      const { width: w, height: h } = canvas.getBoundingClientRect();
      if (!w || !h) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
        canvas.width = Math.round(w * d);
        canvas.height = Math.round(h * d);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      const t = data.summary.begin + elapsed;
      const pts = data.craft.map((k) => k.path.sample(t));
      if (follow && !flat) {
        longitude = (Math.round(pts[focus].lon * 2) * rad) / 2;
        latitude = (Math.round(pts[focus].lat * 2) * rad) / 2;
      }
      position = { w, h };
      const b = basis(),
        { R, project } = b,
        sky = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.72);
      sky.addColorStop(0, "#122f54");
      sky.addColorStop(0.65, "#071526");
      sky.addColorStop(1, "#040913");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      function disc([x, y], r, fill, edge) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, PI * 2);
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (edge) {
          ctx.strokeStyle = edge;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }
      for (let j = 1; j < 430; j++)
        disc(
          [(((j * 977) % 2239) / 2239) * w, (((j * 573) % 1123) / 1123) * h],
          j % 23 ? 0.55 : 1.1,
          j % 5 ? "#b6cde44d" : "#c7e7ffbb",
        );
      const ts = Math.floor(t / 30) * 30;
      const sun = data.solar ? data.solar(ts) : F.sun(data.plan, ts);
      surface(b, sun, t);
      ctx.save();
      ctx.shadowColor = "#229eff";
      ctx.shadowBlur = flat ? 0 : 24;
      ctx.drawImage(tile, w * 0.5 - R, h * 0.5 - (flat ? R / 2 : R), R * 2, flat ? R : R * 2);
      ctx.restore();
      if (!flat) disc([w / 2, h / 2], R, null, "#88ddfcbd");
      const line = (points, color, width = 1, dash = []) => {
        ctx.beginPath();
        let prev;
        for (const p of points) {
          if (p) {
            if (!prev || (flat && Math.abs(prev[0] - p[0]) > R)) ctx.moveTo(...p);
            else ctx.lineTo(...p);
          }
          prev = p;
        }
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.setLineDash(dash);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const curve = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
      for (let j = -60; j <= 60; j += 30)
        line(
          curve(104, (u) => project(V((u * 2 - 1) * PI, j * rad))),
          j ? "#caeaff1e" : "#caeaff42",
        );
      for (let j = -150; j <= 180; j += 30)
        line(
          curve(80, (u) => project(V(j * rad, (u - 0.5) * PI))),
          "#caeaff1e",
        );
      const scale = 1.31;
      const magnify = (p) => (data.displayRadius ? data.displayRadius(p.r) : scale);
      if (tracks) {
        for (const k of data.craft) {
          if (!flat && k.id % data.o.perPlane !== 0) continue;
          const path = k.path;
          const trace = curve(180, (u) => {
            const dt = (u - 0.5) * path.period;
            if (data.displayRadius) {
              const q = flat ? path.sample(t + dt) : path.sample(t, u * 2 * PI);
              return project(q.vec, magnify(q));
            }
            const vec = flat ? path.sample(t + dt).vec : [0, 0, 0];
            if (!flat) {
              const a = k.anomaly * rad + path.n * t + u * PI * 2,
                node = k.node * rad - N.spin * t,
                i = data.plan.inclination * rad;
              vec[0] = cos(a) * cos(node) - sin(a) * cos(i) * sin(node);
              vec[1] = cos(a) * sin(node) + sin(a) * cos(i) * cos(node);
              vec[2] = sin(a) * sin(i);
            }
            return project(vec, scale);
          });
          line(
            trace,
            colors[k.plane] + (flat ? (k.id === focus ? "d9" : "39") : "95"),
            flat && k.id !== focus ? 0.8 : 1.35,
          );
        }
      }
      const sel = pts[focus],
        alpha = data.footprint ? data.footprint(sel) : F.radius(data.craft[0].path.r, data.o.angle),
        east = V(sel.lon * rad + PI / 2, 0),
        north = V(sel.lon * rad, sel.lat * rad + PI / 2);
      const field = curve(78, (u) =>
        project(
          sel.vec.map(
            (v, k) => v * cos(alpha) + sin(alpha) * (east[k] * cos(2 * PI * u) + north[k] * sin(2 * PI * u)),
          ),
        ),
      );
      line(field, "#fae19bcb", 1.3, [4, 3]);
      const sat = pts.map((p) => project(p.vec, magnify(p)));
      marks = [];
      function name(point, text, color, dy = 0) {
        const x = point[0] + 10,
          y = point[1] + dy;
        ctx.font = "bold 11px monospace";
        ctx.textBaseline = "middle";
        const width = ctx.measureText(text).width,
          tx = Math.min(w - width - 8, Math.max(6, x));
        ctx.fillStyle = "#041121dc";
        ctx.fillRect(tx - 4, y - 8, width + 8, 16);
        ctx.fillStyle = color;
        ctx.fillText(text, tx, y);
      }
      for (const [i, j] of data.stations.entries()) {
        const xy = project(j.vec);
        if (!xy) continue;
        const color = data.displayRadius
          ? j.kind === "Target"
            ? coral
            : mint
          : F.blocked(data.o, i, frame.t)
            ? "#ff7c84"
            : mint;
        if (j.kind === "Target") disc(xy, 4, color);
        if (i === data.selectedSite) disc(xy, 9, null, color);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        if (j.kind !== "Target") ctx.strokeRect(xy[0] - 3.5, xy[1] - 3.5, 7, 7);
        if ((flat && w > 690) || i === data.selectedSite) name(xy, j.name, color, 12);
      }
      for (const j of data.jobs) {
        const xy = project(j.vec);
        if (!xy) continue;
        const done = j.delivered !== null && j.delivered <= frame.t,
          captured = j.captured !== null && j.captured <= frame.t;
        const color = done ? mint : captured ? violet : coral;
        disc(xy, 3, color, "#081629");
        disc(xy, 6, null, color + "99");
        if ((flat && w > 650) || frame.state[focus].target === j.id) name(xy, j.name, color, -10);
      }
      for (const [i, f] of frame.state.entries()) {
        const start = sat[i],
          end =
            f.mode === "Forward"
              ? sat[f.peer]
              : f.station >= 0
                ? project(data.stations[f.station].vec)
                : f.target >= 0
                  ? project(data.jobs[f.target].vec)
                  : null;
        if (!start || !end) continue;
        const color = f.mode === "Forward" ? violet : f.mode === "Image" ? coral : mint;
        line([start, end], color + "44", 6);
        line([start, end], color, 1.8, [5, 3]);
      }
      const order = data.craft
        .map((k) => k.id)
        .filter((i) => i !== focus)
        .concat(focus);
      for (const i of order) {
        const xy = sat[i];
        if (!xy) continue;
        marks.push({ xy, i });
        const accent = colors[data.craft[i].plane];
        if (i === focus) {
          disc(xy, 19, accent + "22", accent + "bd");
          line([xy, project(pts[i].vec)], accent, 1, [2, 3]);
        }
        ctx.save();
        ctx.translate(...xy);
        ctx.rotate(-0.36);
        for (const sign of [-1, 1]) {
          ctx.fillStyle = "#183567";
          ctx.strokeStyle = accent;
          ctx.lineWidth = 0.95;
          ctx.fillRect(sign * 5, -3.5, sign * 9, 7);
          ctx.strokeRect(sign * 5, -3.5, sign * 9, 7);
          line(
            [
              [sign * 9.5, -3.5],
              [sign * 9.5, 3.5],
            ],
            accent,
            0.6,
          );
        }
        ctx.fillStyle = frame.state[i].light ? "#ffe4b8" : white;
        ctx.fillRect(-3.5, -4.5, 7, 9);
        ctx.restore();
        name([xy[0] + 5, xy[1]], data.craft[i].name, i === focus ? white : accent, -12);
      }
      canvas.style.cursor = adding ? "crosshair" : flat ? "pointer" : "grab";
      return pts[focus];
    }
    canvas.onpointerdown = (e) => {
      drag = { x: e.clientX, y: e.clientY, longitude, latitude };
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!drag || !last || flat || last[4]) return;
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (Math.hypot(x, y) < 4) return;
      follow = false;
      longitude = wrap(drag.longitude - x * 0.006);
      latitude = Dynamics.clamp(drag.latitude + y * 0.006, -PI / 2, PI / 2);
      draw(...last);
    };
    canvas.onpointercancel = canvas.onlostpointercapture = () => (drag = null);
    canvas.onpointerup = (e) => {
      const a = drag;
      drag = null;
      if (!a || !last || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 5) return;
      const { left, top } = canvas.getBoundingClientRect(),
        x = e.clientX - left,
        y = e.clientY - top;
      if (last[4]) {
        const b = basis(),
          v = b.inverse((x - position.w / 2) / b.R, (position.h / 2 - y) / b.R);
        if (v) place(asin(Dynamics.clamp(v[2], -1, 1)) / rad, atan2(v[1], v[0]) / rad);
      } else {
        const hit = marks.find((m) => Math.hypot(m.xy[0] - x, m.xy[1] - y) < 18);
        if (hit) select(hit.i);
      }
    };
    return {
      draw,
      mode(v) {
        flat = v === "flat";
        follow = v === "follow";
        zoom = 1;
      },
      center(lat, lon) {
        flat = false;
        follow = false;
        latitude = lat * rad;
        longitude = lon * rad;
      },
      scale(f) {
        zoom = Dynamics.clamp(zoom * f, 0.8, 1.9);
      },
      isFollowing: () => follow,
      flat: () => flat,
    };
  }
  return { create };
})();
