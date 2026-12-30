"use strict";
// A small orthographic 3D renderer. Distances between model centers are physical.
// Spacecraft meshes are enlarged so details remain legible at survey distances.
const Scene = (() => {
  const cos = Math.cos,
    sin = Math.sin,
    pi = Math.PI,
    clamp = Dynamics.clamp;
  const colors = ["#7de2ff", "#ffab63"],
    names = ["ASTER", "NOVA"];
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  function stroke(c, pts, color, width = 1, dash = []) {
    c.beginPath();
    for (const p of pts) c.lineTo(p[0], p[1]);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.stroke();
    c.setLineDash([]);
  }
  function dot(c, x, y, r, fill) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * pi);
    c.fillStyle = fill;
    c.fill();
  }
  function background(w, h) {
    const buf = document.createElement("canvas");
    buf.width = w;
    buf.height = h;
    const c = buf.getContext("2d");
    const rnd = Dynamics.gaussian(1781);
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#050a14");
    sky.addColorStop(0.75, "#101f35");
    sky.addColorStop(1, "#102d48");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 430; i++) {
      const x = Math.abs(rnd() * w) % w,
        y = Math.abs(rnd() * h) % h;
      dot(c, x, y, i % 16 === 0 ? 1 : 0.48, "rgba(206,227,251," + (0.15 + Math.abs(rnd()) * 0.23) + ")");
    }
    // Shaded, procedural Earth limb. This art layer has no geographic meaning.
    const s = Math.min(1, 1100 / w),
      W = Math.round(w * s),
      H = Math.round(h * s);
    const earth = document.createElement("canvas");
    earth.width = W;
    earth.height = H;
    const ctx = earth.getContext("2d"),
      img = ctx.createImageData(W, H);
    const random = new Float32Array(65536);
    for (let i = 0; i < random.length; i++) random[i] = rnd();
    function noise(x, y) {
      const X = Math.floor(x),
        Y = Math.floor(y),
        a = x - X,
        b = y - Y;
      const i = X + Y * 256;
      return (
        (random[i & 65535] * (1 - a) + random[(i + 1) & 65535] * a) * (1 - b) +
        (random[(i + 256) & 65535] * (1 - a) + random[(i + 257) & 65535] * a) * b
      );
    }
    const radius = 2.3 * W;
    for (let x = 0; x < W; x++) {
      const tangent = 0.76 * H + radius - Math.sqrt(radius ** 2 - (x - W * 0.73) ** 2);
      for (let y = Math.max(0, Math.floor(tangent) - 80); y < H; y++) {
        const d = y - tangent,
          idx = 4 * (y * W + x),
          light = 0.28 + (0.72 * x) / W;
        let r,
          g,
          b,
          a = 255;
        if (d < 0) {
          const t = Math.exp(d / 13);
          r = 36 + 135 * t ** 4;
          g = 114 + 120 * t * t;
          b = 244;
          a = (t * 172 + 66 * t ** 3) * light;
        } else {
          const u = x * 0.031,
            v = Math.sqrt(d + 1) * 1.47;
          let detail = 0;
          for (let k = 1; k <= 32; k *= 2)
            detail += noise(k * (u + 0.43 * v), k * (v + 0.15 * Math.sin(u))) / Math.pow(k, 0.63);
          const cloud = clamp((detail + 0.18) * 0.8, 0, 1),
            fade = Math.exp(-d / (H * 0.19)),
            shine = Math.exp(-d / 6);
          r = (12 + cloud * 56 + 136 * shine) * light * fade;
          g = (49 + cloud * 76 + 112 * shine) * light * fade;
          b = (96 + cloud * 74 + 94 * shine) * light * fade;
        }
        img.data.set([r, g, b, a], idx);
      }
    }
    ctx.putImageData(img, 0, 0);
    c.drawImage(earth, 0, 0, w, h);
    return buf;
  }
  function mesh(carrier, sign) {
    const faces = [];
    function surface(points, fill, edge = "#0b1428", detail = 0) {
      faces.push({ points, fill, edge, detail });
    }
    // Six individually shaded faces per solid, culled and depth-sorted at draw time.
    function box(center, size, palette, detail = 0) {
      for (let axis = 0; axis < 3; axis++)
        for (const sign of [-1, 1]) {
          const corners = [];
          for (const [a, b] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ]) {
            const v = center.slice();
            v[axis] += (sign * size[axis]) / 2;
            const i = (axis + 1) % 3,
              j = (axis + 2) % 3;
            v[i] += (a * size[i]) / 2;
            v[j] += (b * size[j]) / 2;
            corners.push(v);
          }
          if (sign < 0) corners.reverse();
          surface(corners, palette[2 * axis + (sign + 1) / 2], detail ? "#586b8766" : "#0a1426", detail);
        }
    }
    const steel = ["#64778c", "#acbed2", "#8898aa", "#d8dfe4", "#526886", "#edf4f5"],
      gold = ["#8a5d2c", "#cd8943", "#a06c35", "#ffbb65", "#714629", "#f9d18b"],
      dark = ["#172942", "#1d3654", "#253655", "#374c68", "#102137", "#435e77"];
    const size = carrier ? 1.8 : 1,
      half = size / 2,
      depth = carrier ? 1.78 : 1.95;
    box([0, 0, 0], [size, depth, size], dark);
    box([0, 0, 0.08], [size * 1.012, depth * 0.83, size * 0.73], gold);
    for (const x of [-half, half])
      for (const z of [-half, half]) box([x, 0, z], [0.09, depth + 0.14, 0.09], steel);
    for (const y of [-depth / 2, depth / 2]) {
      box([0, y, 0], [size + 0.04, 0.075, size + 0.04], steel);
      box([0, y * 1.07, 0], [size * 0.74, 0.08, size * 0.74], dark);
      const port = carrier || sign * y < 0;
      if (port) {
        for (let k = 0; k < 10; k++) {
          const r = half * 0.52;
          box(
            [cos((k * pi) / 5) * r, y * 1.15, sin((k * pi) / 5) * r],
            [half * 0.19, 0.14, half * 0.19],
            gold,
          );
        }
        box([0, y * 1.14, 0], [half * 0.48, 0.12, half * 0.48], steel);
      } else box([0, y * 1.12, 0], [0.38, 0.09, 0.38], gold);
    }
    for (const side of [-1, 1]) {
      box([side * (half + 0.18), 0, 0.02], [0.47, 0.23, 0.2], steel);
      const span = carrier ? 3.4 : 1.8,
        start = half + 0.38,
        Y = carrier ? 1.38 : 1.06;
      // Tile the wings so each cell and its frame share a local depth.
      const cols = carrier ? 8 : 5,
        lines = carrier ? 4 : 3;
      for (let a = 0; a < cols; a++)
        for (let j = 0; j < lines; j++) {
          const x = side * (start + ((a + 0.5) * span) / cols),
            y = Y * ((j + 0.5) / lines - 0.5);
          box([x, y, 0], [span / cols, Y / lines, 0.09], steel, 1);
          const color = (a + j) % 2 ? "#234f98" : "#193f82";
          const dx = (span / cols) * 0.469,
            dy = (Y / lines) * 0.463;
          surface(
            [
              [x - dx, y - dy, 0.052],
              [x + dx, y - dy, 0.052],
              [x + dx, y + dy, 0.052],
              [x - dx, y + dy, 0.052],
            ],
            color,
            "#abcdf0",
            1,
          );
        }
      for (const y of [-0.6, 0, 0.6])
        box([side * (half + 0.022), y, 0], [0.05, 0.074, size * 0.94], steel);
    }
    box([0, 0, half + 0.035], [size * 0.67, depth * 0.68, 0.11], dark);
    for (const s of [-1, 1])
      box([s * size * 0.16, 0, half + 0.112], [size * 0.23, depth * 0.58, 0.04], steel);
    if (carrier) {
      box([0.48, -0.45, half + 0.24], [0.05, 0.05, 0.52], steel);
      box([0.48, -0.45, half + 0.53], [0.32, 0.24, 0.1], gold);
    }
    return faces;
  }
  const meshes = [mesh(true, 0), mesh(false, 1), mesh(false, -1)];
  function model(c, id, pos, scale, project) {
    const ordered = [];
    for (const face of meshes[id]) {
      const pts = face.points.map((v) => project(v));
      const [a, b, d] = pts;
      if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0) continue;
      ordered.push({ face, pts, depth: pts.reduce((s, p) => s + p[2], 0) / 4 });
    }
    ordered.sort((a, b) => a.depth - b.depth);
    c.save();
    c.translate(pos[0], pos[1]);
    for (const { pts, face } of ordered) {
      c.beginPath();
      for (const p of pts) c.lineTo(p[0] * scale, p[1] * scale);
      c.closePath();
      c.fillStyle = face.fill;
      c.fill();
      c.strokeStyle = face.edge;
      c.lineWidth = face.detail ? 0.4 : 0.58;
      c.stroke();
    }
    c.restore();
  }
  // A port-plane inset separates the true radial / normal miss from the along-track gap.
  function portScope(c, frame, width, height, focus) {
    if (width < 660) return;
    const candidates = frame.craft
      .map((v, i) => ({ ...v, i }))
      .filter(
        (v) =>
          (focus < 0 || v.i === focus) &&
          ["Approach", "Capture", "Retreat"].includes(v.mode) &&
          v.portRange <= 2.5,
      );
    if (!candidates.length) return;
    const v = candidates.sort((a, b) => a.portRange - b.portRange)[0];
    const [x, y, z] = v.state,
      axial = y * (v.i ? -1 : 1) - Tandem.limits.port;
    const r = Math.max(0.15, Math.hypot(x, z) * 1.15);
    const factor = 52 / r,
      gate = Tandem.limits.position * factor;
    c.save();
    c.translate(width - 178, Math.max(60, height / 2 - 107));
    c.fillStyle = "#081422f5";
    c.strokeStyle = "#334762";
    c.lineWidth = 1;
    c.setLineDash([]);
    c.beginPath();
    c.roundRect(0, 0, 162, 218, 9);
    c.fill();
    c.stroke();
    c.textAlign = "center";
    c.fillStyle = colors[v.i];
    c.font = "bold 11px monospace";
    c.fillText(names[v.i] + "  /  PORT PLANE", 81, 21);
    for (const radius of [52, gate]) {
      c.beginPath();
      c.arc(81, 96, radius, 0, pi * 2);
      c.strokeStyle = radius === 52 ? "#466482" : "#84edbf";
      c.stroke();
    }
    stroke(
      c,
      [
        [23, 96],
        [139, 96],
      ],
      "#92b3ce88",
      1,
      [3, 3],
    );
    stroke(
      c,
      [
        [81, 38],
        [81, 154],
      ],
      "#92b3ce88",
      1,
      [3, 3],
    );
    c.setLineDash([]);
    c.font = "11px monospace";
    c.fillStyle = "#a9c0d7";
    c.fillText("R", 147, 99);
    c.fillText("N", 81, 36);
    dot(c, 81 + x * factor, 96 - z * factor, 4, colors[v.i]);
    c.fillStyle = "#f0f5fb";
    c.fillText("Lateral " + (1000 * Math.hypot(x, z)).toFixed(1) + " mm", 81, 170);
    c.fillText("Axial " + (1000 * axial).toFixed(1) + " mm", 81, 187);
    c.fillStyle = "#84edbf";
    c.fillText("Ring radius 50 mm", 81, 204);
    c.restore();
  }
  function create(canvas) {
    let yaw = -0.48,
      pitch = 0.57,
      zoom = 1,
      focus = -1,
      sky = null,
      travel = true,
      drag = null;
    let current, selection;
    const reset = () => {
      yaw = -0.48;
      pitch = 0.57;
      zoom = 1;
      focus = -1;
    };
    function paint(result = current, index = selection) {
      current = result;
      selection = index;
      if (!result) return;
      const { width: w, height: h } = canvas.getBoundingClientRect();
      if (!w || !h) return;
      const res = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * res) || canvas.height !== Math.round(h * res)) {
        canvas.width = Math.round(w * res);
        canvas.height = Math.round(h * res);
        sky = null;
      }
      const c = canvas.getContext("2d");
      c.setTransform(res, 0, 0, res, 0, 0);
      sky ??= background(Math.round(w), Math.round(h));
      c.drawImage(sky, 0, 0, w, h);
      const frame = result.history[index],
        p = result.plan;
      const pivot = focus < 0 ? [0, 0, 0] : frame.craft[focus].state;
      const basis = (v) => {
        const depth = -v[0] * cos(yaw) + v[1] * sin(yaw);
        return [
          v[1] * cos(yaw) + v[0] * sin(yaw),
          -v[2] * cos(pitch) + depth * sin(pitch),
          depth * cos(pitch) + v[2] * sin(pitch),
        ];
      };
      const extent = Math.max(10, p.span * 0.5, ...frame.craft.map((v) => Dynamics.norm(v.state)));
      const scale = (Math.min(w * 0.39, h * 0.479) / extent) * zoom * (focus < 0 ? 1 : 2.4);
      const at = (v) => {
        const a = basis(minus(v, pivot));
        return [w * 0.5 + a[0] * scale, h * 0.49 + a[1] * scale, a[2]];
      };
      const gridStep =
        10 ** Math.floor(Math.log10(65 / scale)) *
        (65 / scale / 10 ** Math.floor(Math.log10(65 / scale)) > 4 ? 5 : 2);
      for (let j = -9; j <= 9; j++) {
        for (const swap of [true, false]) {
          const pts = [-9, 9].map((k) => at([gridStep * (swap ? k : j), gridStep * (swap ? j : k), 0]));
          stroke(c, pts, j ? "#97c7f012" : "#97c7f03d", 0.9, j ? [] : [5, 5]);
        }
      }
      if (travel) {
        for (let k = 0; k < 2; k++) {
          const pts = result.history.map((f) => at(f.craft[k].state));
          stroke(c, pts, colors[k] + "85", 1.35, [3, 5]);
          stroke(c, pts.slice(0, index + 1), colors[k] + "df", 1.55);
          const goal = at(Tandem.geometry(p, k).station);
          c.strokeStyle = colors[k] + "aa";
          c.beginPath();
          c.arc(goal[0], goal[1], 6, 0, 2 * pi);
          c.stroke();
        }
      }
      if (frame.collecting)
        stroke(
          c,
          frame.craft.map((v) => at(v.state)),
          "#9bf0c8",
          1.5,
          [7, 6],
        );
      const positions = [at([0, 0, 0]), ...frame.craft.map((v) => at(v.state))];
      const size = clamp(Math.min(w, h) * 0.049, 11, 25) * Math.min(1.55, Math.sqrt(zoom));
      const list = positions.map((pt, j) => ({ pt, j })).sort((a, b) => a.pt[2] - b.pt[2]);
      for (const { pt, j } of list) {
        if (j && frame.craft[j - 1].mode === "Docked" && focus !== j - 1) continue;
        if (j && focus < 0 && Math.hypot(positions[0][0] - pt[0], positions[0][1] - pt[1]) < size * 1.55)
          continue;
        if (
          !j &&
          focus >= 0 &&
          Math.hypot(positions[focus + 1][0] - pt[0], positions[focus + 1][1] - pt[1]) <= 95
        )
          continue;
        if (j && focus >= 0 && j !== focus + 1) continue;
        model(c, j, pt, size * (j === 0 ? 1 : 0.78) * (focus === j - 1 && focus !== -1 ? 1.6 : 1), basis);
      }
      function tag(pt, title, sub, color, dx, dy) {
        const [x, y] = pt;
        if (x < -10 || x > w + 10 || y < -10 || y > h + 10) return;
        const tx = clamp(x + dx, 10, w - 109),
          ty = clamp(y + dy, 45, h - 63);
        stroke(
          c,
          [
            [x, y],
            [tx + 5, ty + 7],
          ],
          color + "94",
          0.8,
          [3, 2],
        );
        c.fillStyle = "#07121be6";
        c.beginPath();
        c.roundRect(tx, ty, 98, 38, 5);
        c.fill();
        c.font = "bold 11px monospace";
        c.fillStyle = color;
        c.fillText(title, tx + 9, ty + 15);
        c.font = "11px monospace";
        c.fillStyle = "#dae6ee";
        c.fillText(sub, tx + 9, ty + 30);
      }
      const small = w < 530;
      if (
        focus < 0 ||
        Math.hypot(positions[focus + 1][0] - positions[0][0], positions[focus + 1][1] - positions[0][1]) >
          95
      )
        tag(positions[0], "KESTREL", "8U carrier", "#e9edf4", small ? -46 : -78, small ? 55 : 77);
      for (let k = 0; k < 2; k++) {
        const v = frame.craft[k];
        if ((v.mode === "Docked" && focus !== k) || (focus >= 0 && k !== focus)) continue;
        const pt = positions[k + 1];
        const side = pt[0] >= w / 2 ? 1 : -1;
        const close = Math.hypot(positions[0][0] - pt[0], positions[0][1] - pt[1]) < 100;
        tag(
          pt,
          names[k] + "  /  2U",
          v.portRange.toFixed(2) + " m",
          colors[k],
          close ? (side > 0 ? 27 : -125) : side > 0 ? 10 : -102,
          close ? -100 : pt[1] < h / 2 ? -64 : 38,
        );
      }
      c.font = "11px monospace";
      c.fillStyle = "#b7cddd";
      portScope(c, frame, w, h, focus);
      const ruler = gridStep * scale;
      stroke(
        c,
        [
          [17, h - 29],
          [17, h - 23],
          [17 + ruler, h - 23],
          [17 + ruler, h - 29],
        ],
        "#c8deed",
        1.3,
      );
      c.fillText(Number(gridStep.toPrecision(3)) + " m", 17, h - 35);
      const axes = ["R", "T", "N"];
      for (let i = 0; i < 3; i++) {
        const v = [0, 0, 0];
        v[i] = 1;
        const a = basis(v),
          x = w - 47,
          y = h - 52;
        const color = ["#ffac81", "#82d4ec", "#98e1bb"][i];
        stroke(
          c,
          [
            [x, y],
            [x + 24 * a[0], y + 24 * a[1]],
          ],
          color,
          1.6,
        );
        c.fillStyle = color;
        c.fillText(axes[i], x + 33 * a[0] - 3, y + 33 * a[1] + 4);
      }
    }
    canvas.onpointerdown = (e) => {
      drag = [e.clientX, e.clientY, yaw, pitch];
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!drag) return;
      yaw = drag[2] + (e.clientX - drag[0]) * 0.009;
      pitch = clamp(drag[3] + (e.clientY - drag[1]) * 0.009, 0.08, 1.565);
      paint();
    };
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => (drag = null);
    function control(cmd) {
      if (cmd === "home") reset();
      if (cmd === "top") {
        reset();
        yaw = 0;
        pitch = 1.565;
      }
      if (cmd === "aster" || cmd === "nova") {
        focus = cmd === "aster" ? 0 : 1;
        zoom = 1;
      }
      if (cmd === "plus" || cmd === "minus")
        zoom = clamp(zoom * (cmd === "plus" ? 1.32 : 1 / 1.32), 0.4, 10);
      if (cmd === "paths") travel = !travel;
      paint();
    }
    new ResizeObserver(() => paint()).observe(canvas);
    return { paint, control, reset };
  }
  return { create };
})();
